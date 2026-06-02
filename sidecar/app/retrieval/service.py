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


def status() -> rm.RetrievalEnvStatus:
    info = _index.env_status()
    return rm.RetrievalEnvStatus(
        voyageKeySet=info["voyageKeySet"],
        embedModel=info["embedModel"],
        embedDim=info["embedDim"],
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
) -> rm.RetrievalSearchResult:
    _require_voyage_key()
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
    try:
        out = _index.search(ticker, fiscal_year, form, query, **kwargs)
    except FileNotFoundError as exc:
        raise RetrievalError(str(exc), 404) from exc
    except ValueError as exc:
        raise RetrievalError(str(exc), 400) from exc
    return _search_result_model(out)


def _search_result_model(out: dict) -> rm.RetrievalSearchResult:
    hits = [
        rm.RetrievalHit(
            rank=h["rank"],
            fusedScore=h["fusedScore"],
            denseRank=h["denseRank"],
            denseScore=h["denseScore"],
            lexicalRank=h["lexicalRank"],
            lexicalScore=h["lexicalScore"],
            chunk=rm.RetrievalChunk(**h["chunk"]),
        )
        for h in out["hits"]
    ]
    qe = out["queryEmbedding"]
    return rm.RetrievalSearchResult(
        query=out["query"],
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
