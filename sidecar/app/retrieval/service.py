"""Thin orchestration: index.py dicts -> retrieval_models pydantic DTOs.

Every public function maps one route's inputs to the matching camelCase pydantic
response model. ``RetrievalError`` carries a human-readable message + HTTP status
code; ``routes_retrieval._guard`` translates it into an ``HTTPException`` exactly
like ``edgar_service.EdgarError``.

The error policy mirrors the engine's "no silent fallbacks": a missing index, a
missing Voyage key, or bad input RAISES with a clear message rather than
returning a degraded/empty result.
"""

from __future__ import annotations

from typing import Optional

from .. import retrieval_models as rm
from ..edgar_service import EdgarError
from . import embedding as _embedding
from . import index as _index
from . import judge as _judge
from . import query_transform as _query_transform
from . import rerank as _rerank


class RetrievalError(Exception):
    """A retrieval failure that maps to an HTTP error response."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _require_voyage_key() -> None:
    if not _embedding.voyage_key_set():
        raise RetrievalError(
            "VOYAGE_API_KEY is not set. Add it in Settings before building an "
            "index or embedding a query.",
            400,
        )


def _require_anthropic_key() -> None:
    if not _query_transform.anthropic_key_set():
        raise RetrievalError(
            "ANTHROPIC_API_KEY is not set. Add it in Settings before using "
            "query rewrite or HyDE.",
            400,
        )


def status() -> rm.RetrievalEnvStatus:
    info = _index.env_status()
    return rm.RetrievalEnvStatus(
        voyageKeySet=info["voyageKeySet"],
        anthropicKeySet=_query_transform.anthropic_key_set(),
        embedModel=info["embedModel"],
        embedDim=info["embedDim"],
        rerankModel=_rerank.rerank_model(),
        transformModel=_query_transform.transform_model(),
        indexDir=info["indexDir"],
        indexes=[rm.RetrievalIndexInfo(**i) for i in info["indexes"]],
    )


def list_indexes() -> list[rm.RetrievalIndexInfo]:
    return [rm.RetrievalIndexInfo(**i) for i in _index.list_indexes()]


def build_index(
    ticker: str, fiscal_year: int, form: Optional[str], rebuild: Optional[bool]
) -> rm.RetrievalBuildResult:
    want_rebuild = bool(rebuild)
    # Only need the key when we will actually embed (i.e. build/rebuild). A
    # no-op reuse of an existing index must NOT require the key.
    index_dir = _index._index_dir(ticker, fiscal_year, form)
    if want_rebuild or not _index._exists(index_dir):
        _require_voyage_key()
    try:
        out = _index.build_index(ticker, fiscal_year, form, want_rebuild)
    except EdgarError as exc:  # surfaced from _resolve via the chunker
        raise RetrievalError(exc.message, exc.status_code) from exc
    except (ValueError, FileNotFoundError) as exc:
        raise RetrievalError(str(exc), 400) from exc
    return rm.RetrievalBuildResult(
        index=rm.RetrievalIndexInfo(**out["index"]),
        rebuilt=out["rebuilt"],
        ingestMs=out["ingestMs"],
        chunkMs=out["chunkMs"],
        embedMs=out["embedMs"],
    )


def delete_index(
    ticker: str, fiscal_year: int, form: Optional[str]
) -> rm.DeleteResult:
    return rm.DeleteResult(deleted=_index.delete_index(ticker, fiscal_year, form))


def search(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    query: str,
    topK: Optional[int],
    candidateK: Optional[int],
    rrfK: Optional[int],
    denseWeight: Optional[float],
    lexicalWeight: Optional[float],
    queryMode: Optional[str] = None,
    rerank: Optional[bool] = None,
    rerankModel: Optional[str] = None,
    *,
    embed_query_fn=None,
    rerank_fn=None,
    generate_fn=None,
) -> rm.RetrievalSearchResult:
    """Hybrid search with optional LLM query-transform + Voyage rerank.

    Flow: (1) build the transform (rewrite / HyDE / raw); modes other than
    'raw' require the Anthropic key. (2) require the Voyage key (embedding). (3)
    run hybrid search on the transform's dense/lexical text, fetching candidateK
    hydrated candidates when reranking (else topK). (4) when reranking, score the
    candidate chunk texts with Voyage, reorder by relevance, stamp rerankScore,
    truncate to topK and reassign ``rank`` (``fusedRank`` keeps the pre-rerank
    position); otherwise rerankScore stays None and rank == fusedRank. The
    ``*_fn`` kwargs are test injection seams.
    """
    _require_voyage_key()

    mode = queryMode or "raw"
    if mode not in ("raw", "rewrite", "hyde"):
        raise RetrievalError(
            f"Unknown queryMode {mode!r}; expected 'raw', 'rewrite', or 'hyde'.",
            400,
        )
    if mode != "raw":
        _require_anthropic_key()
    try:
        transform = _query_transform.transform(query, mode, generate_fn=generate_fn)
    except ValueError as exc:
        raise RetrievalError(str(exc), 400) from exc

    do_rerank = bool(rerank)
    rerank_model_used = (rerankModel or _rerank.rerank_model()) if do_rerank else None

    effective_top_k = topK if topK is not None else _index.DEFAULT_TOP_K
    effective_candidate_k = (
        candidateK if candidateK is not None else _index.DEFAULT_CANDIDATE_K
    )

    kwargs = {}
    if topK is not None:
        kwargs["topK"] = topK
    if candidateK is not None:
        kwargs["candidateK"] = candidateK
    if rrfK is not None:
        kwargs["rrfK"] = rrfK
    if denseWeight is not None:
        kwargs["denseWeight"] = denseWeight
    if lexicalWeight is not None:
        kwargs["lexicalWeight"] = lexicalWeight
    if embed_query_fn is not None:
        kwargs["embed_query_fn"] = embed_query_fn
    # When reranking, hydrate the full candidate pool so we can rerank then
    # truncate; otherwise just the topK fused hits.
    kwargs["resultK"] = effective_candidate_k if do_rerank else effective_top_k

    try:
        out = _index.search(
            ticker,
            fiscal_year,
            form,
            transform["denseQuery"],
            transform["lexicalQuery"],
            **kwargs,
        )
    except FileNotFoundError as exc:
        raise RetrievalError(str(exc), 404) from exc
    except ValueError as exc:
        raise RetrievalError(str(exc), 400) from exc

    hits = out["hits"]
    if do_rerank and hits:
        documents = [h["chunk"]["text"] for h in hits]
        try:
            ranked = _rerank.rerank(
                transform["lexicalQuery"],
                documents,
                rerank_model_used,
                rerank_fn=rerank_fn,
            )
        except ValueError as exc:
            raise RetrievalError(str(exc), 400) from exc
        reordered: list = []
        for new_rank, (orig_index, score) in enumerate(ranked, start=1):
            hit = hits[orig_index]
            hit["rerankScore"] = float(score)
            hit["rank"] = new_rank  # fusedRank stays the pre-rerank position
            reordered.append(hit)
        hits = reordered[:effective_top_k]
    out["hits"] = hits

    return _search_result_model(
        out,
        query=query,
        transform=transform,
        reranked=do_rerank,
        rerank_model=rerank_model_used,
    )


def transform_query(query: str, mode: str) -> rm.RetrievalTransform:
    """Preview the rewrite / HyDE transform without running a search."""
    if mode not in ("rewrite", "hyde"):
        raise RetrievalError(
            f"Unknown transform mode {mode!r}; expected 'rewrite' or 'hyde'.",
            400,
        )
    _require_anthropic_key()
    try:
        out = _query_transform.transform(query, mode)
    except ValueError as exc:
        raise RetrievalError(str(exc), 400) from exc
    return rm.RetrievalTransform(**out)


def judge(
    query: str,
    mode: str,
    rewritten: Optional[str],
    hydeDoc: Optional[str],
    hits: list,
    model: Optional[str] = None,
    *,
    judge_fn=None,
) -> rm.RetrievalJudgment:
    """LLM-as-judge over a retrieval result -> ``RetrievalJudgment``.

    The judge reads the query + chunk text (scores withheld) and grades apparent
    relevance + answerability. ``hits`` is a list of ``rm.JudgeHitInput``. The
    Anthropic key is required on the real path; ``judge_fn`` is the test seam.
    """
    if mode not in ("raw", "rewrite", "hyde"):
        raise RetrievalError(
            f"Unknown mode {mode!r}; expected 'raw', 'rewrite', or 'hyde'.",
            400,
        )
    # The key is only needed on the real path; an injected judge_fn (tests) runs
    # key-less, mirroring how query_transform/search gate their injectable seams.
    if judge_fn is None:
        _require_anthropic_key()

    hit_dicts = [
        {
            "rank": h.rank,
            "chunkId": h.chunkId,
            "sectionPath": list(h.sectionPath),
            "containsTable": h.containsTable,
            "text": h.text,
        }
        for h in hits
    ]

    try:
        out = _judge.judge(
            query, mode, rewritten, hydeDoc, hit_dicts, model, judge_fn=judge_fn
        )
    except ValueError as exc:
        raise RetrievalError(str(exc), 400) from exc

    transform = (
        rm.RetrievalTransformJudgment(
            mode=out["transform"]["mode"],
            quality=out["transform"]["quality"],
            comment=out["transform"]["comment"],
        )
        if out["transform"] is not None
        else None
    )

    return rm.RetrievalJudgment(
        query=out["query"],
        model=out["model"],
        answerable=out["answerable"],
        summary=out["summary"],
        missing=out["missing"],
        hits=[
            rm.RetrievalHitJudgment(
                rank=h["rank"],
                chunkId=h["chunkId"],
                grade=h["grade"],
                reason=h["reason"],
            )
            for h in out["hits"]
        ],
        transform=transform,
        markdown=out["markdown"],
        caveat=out["caveat"],
    )


def _search_result_model(
    out: dict,
    *,
    query: str,
    transform: dict,
    reranked: bool,
    rerank_model: Optional[str],
) -> rm.RetrievalSearchResult:
    hits = [
        rm.RetrievalHit(
            rank=h["rank"],
            fusedScore=h["fusedScore"],
            fusedRank=h["fusedRank"],
            denseRank=h["denseRank"],
            denseScore=h["denseScore"],
            lexicalRank=h["lexicalRank"],
            lexicalScore=h["lexicalScore"],
            rerankScore=h["rerankScore"],
            chunk=rm.RetrievalChunk(**h["chunk"]),
        )
        for h in out["hits"]
    ]
    qe = out["queryEmbedding"]
    return rm.RetrievalSearchResult(
        query=query,
        topK=out["topK"],
        candidateK=out["candidateK"],
        rrfK=out["rrfK"],
        denseWeight=out["denseWeight"],
        lexicalWeight=out["lexicalWeight"],
        denseCandidates=out["denseCandidates"],
        lexicalCandidates=out["lexicalCandidates"],
        queryEmbedding=rm.RetrievalQueryEmbedding(
            dim=qe["dim"], norm=qe["norm"], preview=qe["preview"]
        ),
        transform=rm.RetrievalTransform(**transform),
        reranked=reranked,
        rerankModel=rerank_model,
        hits=hits,
    )


def chunks(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    item: Optional[str],
    limit: Optional[int],
    offset: Optional[int],
) -> rm.ChunksResult:
    try:
        total, page = _index.get_chunks(
            ticker, fiscal_year, form, item, limit, offset
        )
    except FileNotFoundError as exc:
        raise RetrievalError(str(exc), 404) from exc
    return rm.ChunksResult(
        total=total,
        chunks=[rm.RetrievalChunk(**c) for c in page],
    )


def embed_query(query: str) -> rm.RetrievalQueryEmbedding:
    _require_voyage_key()
    try:
        info = _index.embed_query_info(query)
    except ValueError as exc:
        raise RetrievalError(str(exc), 400) from exc
    return rm.RetrievalQueryEmbedding(
        dim=info["dim"], norm=info["norm"], preview=info["preview"]
    )
