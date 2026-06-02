"""Our own hybrid retrieval stack over a single 10-K.

The sibling engine (``sec_filings``) is reference only — never imported. This
package reimplements + improves on it: it surfaces RAW per-ranker scores (cosine
similarity AND BM25), a table-aware chunk flag (from edgartools'
``chunked_document``), and tunable fusion knobs (rrfK + per-ranker weights), and
persists per-filing indexes locally under ``sidecar/.data/indexes`` (gitignored).

Module map:
  * ``chunker``   — ingest + chunk a filing (reuses edgar_service._resolve).
  * ``embedding`` — Voyage wrapper (injectable for tests; no key required).
  * ``index``     — persistence + dense/lexical retrieval + weighted RRF fusion.
  * ``service``   — maps index outputs to the retrieval_models pydantic DTOs.
"""

from __future__ import annotations
