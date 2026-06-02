"""Voyage embedding wrapper for documents and queries.

Mirrors the engine's wrapper (``sec_filings.retrieval.embedding``) but reads its
config from ``os.environ`` (the sidecar threads ``VOYAGE_API_KEY`` /
``SIDECAR_EMBED_MODEL`` / ``SIDECAR_EMBED_DIM`` in via Electron main) rather than
pydantic-settings, and exposes the two embed functions as injectable callables.

Why a lazy client: ``voyageai.Client(...)`` authenticates eagerly at
construction, so building it at import time would break imports + tests on
key-less machines. We defer to first use and cache.

Why injectable: the index build/search functions accept optional
``embed_documents_fn`` / ``embed_query_fn`` so tests can pass deterministic fake
vectors (no Voyage key, no network) while production wires up these real ones.

No silent fallbacks: ``truncation=False`` makes over-long input RAISE instead of
being clipped, and we validate the returned vector count + every dimension.
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import TYPE_CHECKING, List

if TYPE_CHECKING:
    from voyageai import Client

# Voyage caps a single request at 1000 texts / 120K tokens; 128 is the safe
# convention here and stays well clear of both limits for filing-sized chunks.
DEFAULT_BATCH_SIZE = 128


def embed_model() -> str:
    """The pinned embedding model (env-overridable, default voyage-4-large)."""
    return os.environ.get("SIDECAR_EMBED_MODEL", "voyage-4-large")


def embed_dim() -> int:
    """The pinned embedding dimension (env-overridable, default 1024)."""
    return int(os.environ.get("SIDECAR_EMBED_DIM", "1024"))


def voyage_key_set() -> bool:
    """Whether a non-empty VOYAGE_API_KEY is present in the environment."""
    return bool(os.environ.get("VOYAGE_API_KEY", ""))


@lru_cache(maxsize=1)
def _get_client() -> "Client":
    """Construct (and cache) the Voyage client lazily.

    Deferred to first use because the constructor authenticates eagerly; the key
    is read from the environment the sidecar was launched with.
    """
    import voyageai

    return voyageai.Client(
        api_key=os.environ.get("VOYAGE_API_KEY", ""),
        max_retries=2,
        timeout=60.0,
    )


def _embed(texts: List[str], *, input_type: str) -> List[List[float]]:
    """Embed ``texts`` with the pinned model, validating each vector's dimension."""
    model = embed_model()
    dim = embed_dim()
    resp = _get_client().embed(
        texts,
        model=model,
        input_type=input_type,
        output_dimension=dim,
        truncation=False,  # over-long input must RAISE, never be silently clipped
    )
    vectors = resp.embeddings
    if len(vectors) != len(texts):
        raise RuntimeError(
            f"Voyage returned {len(vectors)} vectors for {len(texts)} inputs."
        )
    for vec in vectors:
        if len(vec) != dim:
            raise RuntimeError(
                f"Voyage returned a vector of dim {len(vec)}, expected {dim}."
            )
    return vectors


def embed_documents(
    texts: List[str], *, batch_size: int = DEFAULT_BATCH_SIZE
) -> List[List[float]]:
    """Embed corpus chunks, batching client calls; vectors align 1:1 with ``texts``."""
    if batch_size <= 0:
        raise ValueError(f"batch_size must be positive, got {batch_size}.")
    vectors: List[List[float]] = []
    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]
        vectors.extend(_embed(batch, input_type="document"))
    return vectors


def embed_query(text: str) -> List[float]:
    """Embed a single search query (Voyage's asymmetric 'query' input type)."""
    return _embed([text], input_type="query")[0]
