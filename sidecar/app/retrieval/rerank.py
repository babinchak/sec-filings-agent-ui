"""Voyage rerank wrapper — a cross-encoder reorder of the fused candidates.

Hybrid (dense + lexical RRF) is a cheap recall pass; a reranker is the precision
pass. ``rerank(query, documents)`` scores every candidate chunk against the query
with Voyage's cross-encoder and returns ``(original_index, relevance_score)``
pairs best-first, so the caller can reorder its candidate list and truncate.

We reuse the embedding module's lazy-client + key-check pattern: the same
``VOYAGE_API_KEY`` covers both embeddings and rerank, and the client constructor
authenticates eagerly, so we defer construction to first use and cache it.

Injectable: ``rerank_fn`` lets tests pass a deterministic reordering with no
Voyage key + no network, mirroring the embed-fn injection used elsewhere.

No silent fallbacks: ``truncation=True`` is set because over-long candidate
documents are expected for filing-sized chunks and clipping them for SCORING
(not storage) is acceptable; the underlying chunk text is never mutated.
"""

from __future__ import annotations

import os
from typing import Callable, List, Optional, Tuple

from . import embedding as _embedding

# A (query, documents, model, top_k) -> list[(orig_index, relevance_score)]
# function, best-first. Injected in tests; defaults to the real Voyage call.
RerankFn = Callable[[str, List[str], str, Optional[int]], List[Tuple[int, float]]]

_DEFAULT_MODEL = "rerank-2.5"


def rerank_model() -> str:
    """The pinned Voyage rerank model (env-overridable, default rerank-2.5)."""
    return os.environ.get("SIDECAR_RERANK_MODEL", _DEFAULT_MODEL)


def voyage_key_set() -> bool:
    """Whether a non-empty VOYAGE_API_KEY is present (reuses embedding.py)."""
    return _embedding.voyage_key_set()


def _real_rerank(
    query: str, documents: List[str], model: str, top_k: Optional[int]
) -> List[Tuple[int, float]]:
    """Call Voyage rerank; return (orig_index, relevance_score) best-first.

    Uses the embedding module's cached, lazily-constructed Voyage client so we
    don't authenticate a second client.
    """
    result = _embedding._get_client().rerank(
        query,
        documents,
        model=model,
        top_k=top_k,
        truncation=True,
    )
    return [
        (int(r.index), float(r.relevance_score)) for r in result.results
    ]


def rerank(
    query: str,
    documents: List[str],
    model: Optional[str] = None,
    top_k: Optional[int] = None,
    *,
    rerank_fn: Optional[RerankFn] = None,
) -> List[Tuple[int, float]]:
    """Rerank ``documents`` against ``query``; (orig_index, score) best-first.

    Indices are positions into the input ``documents`` list, so the caller can
    map a result back to its candidate hit. ``rerank_fn`` is injectable for
    tests; the real path uses Voyage and requires ``VOYAGE_API_KEY``.

    An empty ``documents`` list short-circuits to ``[]`` (no client call).
    """
    if not query or not query.strip():
        raise ValueError("query must be a non-empty string.")
    if not documents:
        return []
    mdl = model or rerank_model()
    fn = rerank_fn or _real_rerank
    return fn(query, documents, mdl, top_k)
