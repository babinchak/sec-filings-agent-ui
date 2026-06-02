"""Per-filing index persistence + hybrid (dense + lexical) search.

Each ``(ticker.upper(), fiscalYear, form)`` filing gets its own subdir under
``sidecar/.data/indexes`` (cwd-independent, gitignored) holding:

  * ``vectors.npy``  — float32 ``[n, dim]``, L2-normalized (so a dot product IS
    cosine similarity).
  * ``chunks.json``  — the chunk dicts in the SAME positional order as the rows
    of ``vectors.npy`` and the documents of the bm25s index. This order is the
    contract binding the three artifacts; never reorder between build and load.
  * ``meta.json``    — accessionNo, company, embedModel, embedDim, builtAt,
    chunkCount, tableChunkCount.
  * ``bm25/``        — a bm25s index dir + ``chunk_ids.json`` mapping bm25s'
    positional doc index back to our chunkId (mirrors the engine's lexical.py).

Search runs both rankers to ``candidateK`` depth, records RAW per-ranker scores
(cosine for dense, BM25 for lexical) and 1-based ranks, then fuses with
**weighted** Reciprocal Rank Fusion:

    fused = denseWeight/(rrfK + denseRank) + lexicalWeight/(rrfK + lexicalRank)

A rank term is present only if the chunk appeared in that ranker's candidate
list; otherwise that term contributes 0 and the rank is reported as ``None``.

This module is pure-Python orchestration over numpy + bm25s; the embedder is
INJECTED (``embed_documents_fn`` / ``embed_query_fn``) so the whole pipeline is
testable with deterministic fake vectors and no Voyage key.
"""

from __future__ import annotations

import json
import shutil
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import bm25s
import numpy as np

from . import chunker as _chunker
from . import embedding as _embedding

EmbedDocumentsFn = Callable[[List[str]], List[List[float]]]
EmbedQueryFn = Callable[[str], List[float]]

# Engine-mirrored defaults (sec_filings.retrieval.hybrid CANDIDATE_K / RRF_K).
DEFAULT_TOP_K = 8
DEFAULT_CANDIDATE_K = 30
DEFAULT_RRF_K = 60
DEFAULT_DENSE_WEIGHT = 1.0
DEFAULT_LEXICAL_WEIGHT = 1.0

# cwd-independent: sidecar/.data/indexes (this file is sidecar/app/retrieval/).
DATA_DIR = Path(__file__).resolve().parents[2] / ".data" / "indexes"

_VECTORS_FILE = "vectors.npy"
_CHUNKS_FILE = "chunks.json"
_META_FILE = "meta.json"
_BM25_DIR = "bm25"
_BM25_CHUNK_IDS = "chunk_ids.json"


# ---------------------------------------------------------------------------
# Paths / layout
# ---------------------------------------------------------------------------


def _form_name(form: Optional[str]) -> str:
    return (form or "10-K").strip() or "10-K"


def _slug(ticker: str, fiscal_year: int, form: Optional[str]) -> str:
    safe_form = _form_name(form).replace("/", "-").replace("\\", "-")
    return f"{ticker.upper()}_{fiscal_year}_{safe_form}"


def _index_dir(ticker: str, fiscal_year: int, form: Optional[str]) -> Path:
    return DATA_DIR / _slug(ticker, fiscal_year, form)


def _exists(index_dir: Path) -> bool:
    return (
        (index_dir / _META_FILE).exists()
        and (index_dir / _VECTORS_FILE).exists()
        and (index_dir / _CHUNKS_FILE).exists()
        and (index_dir / _BM25_DIR).is_dir()
    )


def _dir_size_bytes(path: Path) -> int:
    total = 0
    for p in path.rglob("*"):
        if p.is_file():
            try:
                total += p.stat().st_size
            except OSError:
                pass
    return total


# ---------------------------------------------------------------------------
# Embedding helpers
# ---------------------------------------------------------------------------


def _normalize_rows(matrix: np.ndarray) -> np.ndarray:
    """L2-normalize each row; zero rows stay zero (avoids divide-by-zero)."""
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    return (matrix / norms).astype(np.float32)


def _vectors_to_matrix(vectors: List[List[float]], dim: int) -> np.ndarray:
    arr = np.asarray(vectors, dtype=np.float32)
    if arr.ndim != 2 or arr.shape[1] != dim:
        raise ValueError(
            f"Embedder returned shape {arr.shape}, expected (*, {dim})."
        )
    return arr


# ---------------------------------------------------------------------------
# Index meta -> info dict (RetrievalIndexInfo shape)
# ---------------------------------------------------------------------------


def _info_from_meta(
    ticker: str, fiscal_year: int, form: Optional[str], meta: Dict[str, Any], size_bytes: int
) -> Dict[str, Any]:
    return {
        "ticker": ticker.upper(),
        "fiscalYear": fiscal_year,
        "form": _form_name(form),
        "accessionNo": meta.get("accessionNo"),
        "company": meta.get("company"),
        "chunkCount": int(meta.get("chunkCount", 0)),
        "tableChunkCount": int(meta.get("tableChunkCount", 0)),
        "embedModel": str(meta.get("embedModel", "")),
        "embedDim": int(meta.get("embedDim", 0)),
        "builtAt": meta.get("builtAt"),
        "sizeBytes": size_bytes,
    }


def _read_meta(index_dir: Path) -> Dict[str, Any]:
    return json.loads((index_dir / _META_FILE).read_text(encoding="utf-8"))


def _read_chunks(index_dir: Path) -> List[Dict[str, Any]]:
    return json.loads((index_dir / _CHUNKS_FILE).read_text(encoding="utf-8"))


# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------


def build_index(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    rebuild: bool = False,
    *,
    embed_documents_fn: Optional[EmbedDocumentsFn] = None,
    chunk_filing_fn: Optional[Callable[[str, int, Optional[str]], Tuple[Dict[str, Any], List[Dict[str, Any]]]]] = None,
) -> Dict[str, Any]:
    """Build (or reuse) the index for one filing.

    Returns a dict with ``index`` (RetrievalIndexInfo shape), ``rebuilt``, and
    the per-phase timings ``ingestMs`` / ``chunkMs`` / ``embedMs``. If the index
    already exists and ``rebuild`` is False, returns immediately with
    ``rebuilt=False`` and zero timings (no re-embedding).

    ``embed_documents_fn`` / ``chunk_filing_fn`` are injectable for tests; both
    default to the real Voyage embedder + edgartools chunker.
    """
    index_dir = _index_dir(ticker, fiscal_year, form)

    if _exists(index_dir) and not rebuild:
        meta = _read_meta(index_dir)
        return {
            "index": _info_from_meta(
                ticker, fiscal_year, form, meta, _dir_size_bytes(index_dir)
            ),
            "rebuilt": False,
            "ingestMs": 0,
            "chunkMs": 0,
            "embedMs": 0,
        }

    embed_fn = embed_documents_fn or _embedding.embed_documents
    chunk_fn = chunk_filing_fn or _chunker.chunk_filing
    dim = _embedding.embed_dim()
    model = _embedding.embed_model()

    # Ingest + chunk are fused inside the chunker (it calls _resolve which does
    # the network fetch + parse). We bracket the whole call as the chunk phase
    # but separately measure the _resolve (ingest) portion when using the real
    # chunker by timing around it; for injected chunkers ingestMs is folded in.
    t0 = time.perf_counter()
    filing_meta, chunks = chunk_fn(ticker, fiscal_year, form)
    chunk_ms = int(round((time.perf_counter() - t0) * 1000))
    # Ingest time is not separable from chunk time without instrumenting
    # edgartools internals; we attribute the parse/fetch to ingestMs by
    # convention and leave chunkMs for the pure splitting once the parse is
    # cached. Re-running chunk over the cached parse is near-instant, so split:
    ingest_ms = chunk_ms
    # Re-time the pure chunking against the now-cached parse for a clean split.
    if chunk_filing_fn is None:
        t1 = time.perf_counter()
        filing_meta, chunks = chunk_fn(ticker, fiscal_year, form)
        chunk_ms = int(round((time.perf_counter() - t1) * 1000))
        ingest_ms = max(0, ingest_ms - chunk_ms)

    if not chunks:
        raise ValueError(
            f"No chunks produced for {ticker.upper()} FY{fiscal_year} "
            f"{_form_name(form)}; cannot build an index."
        )

    texts = [c["text"] for c in chunks]

    t2 = time.perf_counter()
    vectors = embed_fn(texts)
    embed_ms = int(round((time.perf_counter() - t2) * 1000))

    matrix = _normalize_rows(_vectors_to_matrix(vectors, dim))
    if matrix.shape[0] != len(chunks):
        raise RuntimeError(
            f"Embedder returned {matrix.shape[0]} vectors for {len(chunks)} chunks."
        )

    table_chunk_count = sum(1 for c in chunks if c.get("containsTable"))
    meta = {
        "accessionNo": filing_meta.get("accessionNo"),
        "company": filing_meta.get("company"),
        "embedModel": model,
        "embedDim": dim,
        "builtAt": datetime.now().isoformat(),
        "chunkCount": len(chunks),
        "tableChunkCount": table_chunk_count,
    }

    # Write atomically-ish: build into the (possibly pre-existing) dir, replacing
    # the bm25 subdir wholesale so a rebuild never mixes old/new artifacts.
    index_dir.mkdir(parents=True, exist_ok=True)
    np.save(index_dir / _VECTORS_FILE, matrix)
    (index_dir / _CHUNKS_FILE).write_text(
        json.dumps(chunks), encoding="utf-8"
    )
    (index_dir / _META_FILE).write_text(json.dumps(meta), encoding="utf-8")
    _build_bm25(index_dir, chunks)

    return {
        "index": _info_from_meta(
            ticker, fiscal_year, form, meta, _dir_size_bytes(index_dir)
        ),
        "rebuilt": True,
        "ingestMs": ingest_ms,
        "chunkMs": chunk_ms,
        "embedMs": embed_ms,
    }


def _build_bm25(index_dir: Path, chunks: List[Dict[str, Any]]) -> None:
    """Build + persist a bm25s index over the chunk texts (mirrors engine lexical.py)."""
    bm25_dir = index_dir / _BM25_DIR
    if bm25_dir.exists():
        shutil.rmtree(bm25_dir)
    bm25_dir.mkdir(parents=True, exist_ok=True)

    tokens = bm25s.tokenize(
        [c["text"] for c in chunks], stopwords="en", show_progress=False
    )
    retriever = bm25s.BM25()
    retriever.index(tokens, show_progress=False)
    retriever.save(str(bm25_dir), show_progress=False)

    chunk_ids = [c["chunkId"] for c in chunks]
    (bm25_dir / _BM25_CHUNK_IDS).write_text(json.dumps(chunk_ids), encoding="utf-8")


# ---------------------------------------------------------------------------
# Search
# ---------------------------------------------------------------------------


def _query_embedding_info(raw_vec: List[float]) -> Dict[str, Any]:
    """{dim, norm (of the RAW pre-normalization vector), preview (first 8 dims)}."""
    arr = np.asarray(raw_vec, dtype=np.float32)
    return {
        "dim": int(arr.shape[0]),
        "norm": float(np.linalg.norm(arr)),
        "preview": [float(x) for x in arr[:8]],
    }


def search(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    dense_text: str,
    lexical_text: Optional[str] = None,
    topK: int = DEFAULT_TOP_K,
    candidateK: int = DEFAULT_CANDIDATE_K,
    rrfK: int = DEFAULT_RRF_K,
    denseWeight: float = DEFAULT_DENSE_WEIGHT,
    lexicalWeight: float = DEFAULT_LEXICAL_WEIGHT,
    resultK: Optional[int] = None,
    *,
    embed_query_fn: Optional[EmbedQueryFn] = None,
) -> Dict[str, Any]:
    """Hybrid search over a persisted filing index.

    ``dense_text`` is embedded for the dense (cosine) ranker; ``lexical_text``
    (default: ``dense_text``) is bm25-searched. They differ for HyDE, where the
    dense ranker embeds a hypothetical answer doc while the lexical ranker keeps
    the literal question — so ``queryEmbedding`` reflects ``dense_text`` (the
    HyDE doc embedding, intentionally inspectable).

    Returns a dict matching ``RetrievalSearchResult`` (sans pydantic): the echoed
    knobs, candidate counts, the query-embedding summary, and the fused ``hits``
    (each carrying RAW denseScore/lexicalScore + 1-based ranks, ``None`` where
    the chunk missed that ranker, plus ``fusedRank`` = 1-based position by fused
    score). ``resultK`` (default ``topK``) is how many fused candidates to
    hydrate + return; a reranking caller passes ``candidateK`` here so it can
    rerank then truncate to ``topK`` itself.
    """
    if dense_text is None or not str(dense_text).strip():
        raise ValueError("dense_text must be a non-empty string.")
    if lexical_text is None:
        lexical_text = dense_text
    if not str(lexical_text).strip():
        raise ValueError("lexical_text must be a non-empty string.")
    if topK <= 0 or candidateK <= 0:
        raise ValueError("topK and candidateK must be positive.")
    if rrfK <= 0:
        raise ValueError(f"rrfK must be positive, got {rrfK}.")
    effective_k = topK if resultK is None else resultK
    if effective_k <= 0:
        raise ValueError("resultK must be positive.")

    index_dir = _index_dir(ticker, fiscal_year, form)
    if not _exists(index_dir):
        raise FileNotFoundError(
            f"No index for {ticker.upper()} FY{fiscal_year} {_form_name(form)}. "
            "Build it first."
        )

    chunks = _read_chunks(index_dir)
    chunk_by_id = {c["chunkId"]: c for c in chunks}
    matrix = np.load(index_dir / _VECTORS_FILE)
    n = matrix.shape[0]

    embed_fn = embed_query_fn or _embedding.embed_query
    raw_vec = list(embed_fn(dense_text))
    q_info = _query_embedding_info(raw_vec)

    # --- Dense: cosine = normalized(vectors) @ normalized(q) ---
    q = np.asarray(raw_vec, dtype=np.float32)
    q_norm = np.linalg.norm(q)
    q_unit = q / q_norm if q_norm != 0 else q
    cosine = matrix @ q_unit  # rows already L2-normalized at build
    dense_k = min(candidateK, n)
    # Top candidateK by cosine (argpartition for speed, then sort that slice).
    if dense_k >= n:
        top_idx = np.argsort(-cosine)
    else:
        part = np.argpartition(-cosine, dense_k - 1)[:dense_k]
        top_idx = part[np.argsort(-cosine[part])]
    dense_ranked: List[Tuple[str, float]] = [
        (chunks[int(i)]["chunkId"], float(cosine[int(i)])) for i in top_idx[:dense_k]
    ]

    # --- Lexical: bm25s retrieve top candidateK ---
    lexical_ranked = _bm25_search(index_dir, lexical_text, candidateK)

    dense_rank: Dict[str, int] = {}
    dense_score: Dict[str, float] = {}
    for rank, (cid, score) in enumerate(dense_ranked, start=1):
        dense_rank[cid] = rank
        dense_score[cid] = score

    lexical_rank: Dict[str, int] = {}
    lexical_score: Dict[str, float] = {}
    for rank, (cid, score) in enumerate(lexical_ranked, start=1):
        lexical_rank[cid] = rank
        lexical_score[cid] = score

    # --- Weighted RRF over the union of candidate ids ---
    fused: Dict[str, float] = {}
    for cid in set(dense_rank) | set(lexical_rank):
        score = 0.0
        if cid in dense_rank:
            score += denseWeight / (rrfK + dense_rank[cid])
        if cid in lexical_rank:
            score += lexicalWeight / (rrfK + lexical_rank[cid])
        fused[cid] = score

    ordered = sorted(fused.items(), key=lambda kv: (-kv[1], kv[0]))
    top = ordered[:effective_k]

    # fusedRank is the 1-based position by fused score, assigned BEFORE any
    # rerank; rank starts equal to it and a reranking caller reassigns rank.
    hits: List[Dict[str, Any]] = []
    for rank, (cid, fused_score) in enumerate(top, start=1):
        chunk = chunk_by_id[cid]
        hits.append(
            {
                "rank": rank,
                "fusedRank": rank,
                "fusedScore": float(fused_score),
                "denseRank": dense_rank.get(cid),
                "denseScore": dense_score.get(cid),
                "lexicalRank": lexical_rank.get(cid),
                "lexicalScore": lexical_score.get(cid),
                "rerankScore": None,
                "chunk": chunk,
            }
        )

    return {
        "topK": topK,
        "candidateK": candidateK,
        "rrfK": rrfK,
        "denseWeight": float(denseWeight),
        "lexicalWeight": float(lexicalWeight),
        "denseCandidates": len(dense_ranked),
        "lexicalCandidates": len(lexical_ranked),
        "queryEmbedding": q_info,
        "hits": hits,
    }


def _bm25_search(index_dir: Path, query: str, k: int) -> List[Tuple[str, float]]:
    """Top-``k`` (chunkId, bm25Score) pairs (clamped to corpus size)."""
    bm25_dir = index_dir / _BM25_DIR
    chunk_ids = json.loads(
        (bm25_dir / _BM25_CHUNK_IDS).read_text(encoding="utf-8")
    )
    retriever = bm25s.BM25.load(str(bm25_dir), load_corpus=False, mmap=False)
    k = min(k, len(chunk_ids))
    if k <= 0:
        return []
    query_tokens = bm25s.tokenize(query, stopwords="en", show_progress=False)
    idx, scores = retriever.retrieve(query_tokens, k=k, show_progress=False)
    results: List[Tuple[str, float]] = []
    for position, score in zip(idx[0], scores[0]):
        results.append((chunk_ids[int(position)], float(score)))
    return results


# ---------------------------------------------------------------------------
# Inventory / inspection
# ---------------------------------------------------------------------------


def _parse_slug(name: str) -> Optional[Tuple[str, int, str]]:
    """Reverse ``_slug`` -> (ticker, fiscalYear, form); None if malformed."""
    parts = name.split("_")
    if len(parts) < 3:
        return None
    ticker = parts[0]
    try:
        fiscal_year = int(parts[1])
    except ValueError:
        return None
    form = "_".join(parts[2:])
    return ticker, fiscal_year, form


def list_indexes() -> List[Dict[str, Any]]:
    """All persisted indexes as RetrievalIndexInfo-shaped dicts."""
    if not DATA_DIR.exists():
        return []
    out: List[Dict[str, Any]] = []
    for child in sorted(DATA_DIR.iterdir()):
        if not child.is_dir() or not _exists(child):
            continue
        parsed = _parse_slug(child.name)
        if parsed is None:
            continue
        ticker, fiscal_year, form = parsed
        meta = _read_meta(child)
        out.append(
            _info_from_meta(ticker, fiscal_year, form, meta, _dir_size_bytes(child))
        )
    return out


def delete_index(ticker: str, fiscal_year: int, form: Optional[str]) -> bool:
    """Delete a persisted index; True if it existed and was removed."""
    index_dir = _index_dir(ticker, fiscal_year, form)
    if not index_dir.exists():
        return False
    shutil.rmtree(index_dir)
    return True


def get_chunks(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    item: Optional[str],
    limit: Optional[int],
    offset: Optional[int],
) -> Tuple[int, List[Dict[str, Any]]]:
    """Page through a persisted index's chunks, optionally filtered by ``item``."""
    index_dir = _index_dir(ticker, fiscal_year, form)
    if not _exists(index_dir):
        raise FileNotFoundError(
            f"No index for {ticker.upper()} FY{fiscal_year} {_form_name(form)}. "
            "Build it first."
        )
    chunks = _read_chunks(index_dir)
    if item:
        chunks = [c for c in chunks if c.get("item") == item]
    total = len(chunks)
    start = max(0, offset or 0)
    if limit is not None and limit >= 0:
        page = chunks[start : start + limit]
    else:
        page = chunks[start:]
    return total, page


def env_status() -> Dict[str, Any]:
    """Environment + index-inventory snapshot for the Retrieval Lab page."""
    return {
        "voyageKeySet": _embedding.voyage_key_set(),
        "embedModel": _embedding.embed_model(),
        "embedDim": _embedding.embed_dim(),
        "indexDir": str(DATA_DIR),
        "indexes": list_indexes(),
    }


def embed_query_info(
    query: str, *, embed_query_fn: Optional[EmbedQueryFn] = None
) -> Dict[str, Any]:
    """Embed ``query`` and return the {dim, norm, preview} summary only."""
    if not query or not query.strip():
        raise ValueError("query must be a non-empty string.")
    embed_fn = embed_query_fn or _embedding.embed_query
    raw_vec = list(embed_fn(query))
    return _query_embedding_info(raw_vec)
