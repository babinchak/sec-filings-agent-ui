"""Ingest + chunk a single 10-K into retrieval units.

Two paths, both producing the same chunk-dict shape (mirroring the
``RetrievalChunk`` DTO):

  1. **Preferred — edgartools' ``chunked_document``.** It is already table-aware,
     so we iterate its chunks, join each chunk's block text, and set
     ``containsTable`` via the engine's Table-block check (mirrors
     ``edgar_service.chunk_stats``: ``any("Table" in type(b).__name__ ...)``).
     ``item`` / ``sectionPath`` are derived best-effort from each chunk's blocks
     and fall back to ``""`` / ``[]`` when edgartools exposes nothing usable.

  2. **Fallback — section-based split.** When ``chunked_document`` is missing or
     empty we split the parsed narrative sections sentence-granular into
     ~``TARGET_TOKENS`` chunks (engine-style greedy packing). No table flag is
     available on this path, so ``containsTable`` is False.

Deterministic ids: ``chunkId = sha1(f"{accession}:{index}")`` so re-chunking the
same filing yields stable ids. ``charStart`` / ``charEnd`` are running offsets
into the concatenated chunk text (each chunk's text is contiguous in that
virtual stream), which keeps every chunk addressable for the inspector UI.
"""

from __future__ import annotations

import hashlib
import re
from functools import lru_cache
from typing import Any, Callable, Dict, List, Optional, Tuple

from .. import edgar_service

TokenCounter = Callable[[str], int]

# Sentence-granular packing target for the fallback path (engine default).
TARGET_TOKENS = 500
OVERLAP_TOKENS = 50

# A sentence ends at . ! or ? (optionally a closing quote/bracket), then space.
_SENTENCE_BOUNDARY = re.compile(r"[.!?][\"')\]]?\s+")

# Narrative sections we try, in document order, for the fallback path. Keyed by
# the edgartools attribute name -> a human item label / title.
_FALLBACK_SECTIONS: List[Tuple[str, str, str]] = [
    ("business", "Item 1", "Business"),
    ("risk_factors", "Item 1A", "Risk Factors"),
    ("management_discussion", "Item 7", "Management Discussion and Analysis"),
]


@lru_cache(maxsize=1)
def _default_token_counter() -> TokenCounter:
    """tiktoken cl100k_base counter, loaded lazily and cached."""
    import tiktoken

    encoding = tiktoken.get_encoding("cl100k_base")
    return lambda text: len(encoding.encode(text))


def _chunk_id(accession: str, index: int) -> str:
    """Deterministic id from (accession, positional index)."""
    return hashlib.sha1(f"{accession}:{index}".encode("utf-8")).hexdigest()


def _block_text(block: Any) -> str:
    """Best-effort plain text for a single chunked_document block."""
    for attr in ("text", "content", "markdown"):
        val = getattr(block, attr, None)
        if isinstance(val, str) and val.strip():
            return val
        if callable(val):
            try:
                out = val()
            except Exception:  # noqa: BLE001 - block rendering is best-effort
                continue
            if isinstance(out, str) and out.strip():
                return out
    text = str(block)
    return text if text and not text.startswith("<") else ""


def _chunk_blocks_text(chunk: Any) -> str:
    """Join the text of every block in one chunked_document chunk."""
    parts = [_block_text(b) for b in chunk]
    return "\n".join(p for p in parts if p)


def _derive_item_and_path(chunk: Any) -> Tuple[str, List[str]]:
    """Best-effort (item, sectionPath) for a chunk; ('', []) when unavailable."""
    # edgartools chunks sometimes expose item/section hints on blocks.
    for b in chunk:
        for attr in ("item", "section", "section_name", "heading"):
            val = getattr(b, attr, None)
            if isinstance(val, str) and val.strip():
                return val.strip(), [val.strip()]
    return "", []


def _chunk_from_chunked_document(parsed: Any, accession: str) -> List[Dict[str, Any]]:
    """Produce chunk dicts from edgartools' (table-aware) chunked_document."""
    cd = getattr(parsed, "chunked_document", None)
    if cd is None:
        return []
    raw_chunks = list(getattr(cd, "chunks", []) or [])
    if not raw_chunks:
        return []

    counter = _default_token_counter()
    out: List[Dict[str, Any]] = []
    cursor = 0
    for index, chunk in enumerate(raw_chunks):
        text = _chunk_blocks_text(chunk)
        if not text:
            continue
        # Mirror edgar_service.chunk_stats' table detection exactly.
        contains_table = any("Table" in type(b).__name__ for b in chunk)
        item, section_path = _derive_item_and_path(chunk)
        char_start = cursor
        char_end = cursor + len(text)
        cursor = char_end
        out.append(
            {
                "chunkId": _chunk_id(accession, index),
                "item": item,
                "sectionPath": section_path,
                "text": text,
                "tokenCount": counter(text),
                "charStart": char_start,
                "charEnd": char_end,
                "containsTable": contains_table,
            }
        )
    return out


def _sentence_spans(text: str) -> List[Tuple[int, int]]:
    """Contiguous (start, end) char spans, one per sentence, covering ``text``."""
    spans: List[Tuple[int, int]] = []
    start = 0
    for match in _SENTENCE_BOUNDARY.finditer(text):
        end = match.end()
        spans.append((start, end))
        start = end
    if start < len(text):
        spans.append((start, len(text)))
    return spans


def _pack_section(
    text: str,
    item: str,
    title: str,
    counter: TokenCounter,
) -> List[Tuple[str, str, List[str], int]]:
    """Greedily pack a section's sentences into ~TARGET_TOKENS chunks.

    Returns (text, item, sectionPath, tokenCount) tuples (offsets are assigned by
    the caller against the concatenated stream).
    """
    spans = _sentence_spans(text)
    if not spans:
        return []
    span_tokens = [counter(text[s:e]) for s, e in spans]
    section_path = [item, title]

    chunks: List[Tuple[str, str, List[str], int]] = []
    i = 0
    n = len(spans)
    while i < n:
        j = i
        running = 0
        while j < n and (j == i or running + span_tokens[j] <= TARGET_TOKENS):
            running += span_tokens[j]
            j += 1
        chunk_text = text[spans[i][0] : spans[j - 1][1]]
        chunks.append((chunk_text, item, section_path, running))
        if j >= n:
            break
        # Carry ~OVERLAP_TOKENS of trailing context into the next chunk.
        overlap = 0
        k = j
        while k > i + 1 and overlap < OVERLAP_TOKENS:
            k -= 1
            overlap += span_tokens[k]
        i = k
    return chunks


def _chunk_from_sections(parsed: Any, accession: str) -> List[Dict[str, Any]]:
    """Fallback: sentence-granular split over the parsed narrative sections."""
    counter = _default_token_counter()
    packed: List[Tuple[str, str, List[str], int]] = []
    for attr, item, title in _FALLBACK_SECTIONS:
        raw = getattr(parsed, attr, "") or ""
        section_text = str(raw).strip()
        if not section_text:
            continue
        packed.extend(_pack_section(section_text, item, title, counter))

    out: List[Dict[str, Any]] = []
    cursor = 0
    for index, (text, item, section_path, token_count) in enumerate(packed):
        char_start = cursor
        char_end = cursor + len(text)
        cursor = char_end
        out.append(
            {
                "chunkId": _chunk_id(accession, index),
                "item": item,
                "sectionPath": section_path,
                "text": text,
                "tokenCount": token_count,
                "charStart": char_start,
                "charEnd": char_end,
                "containsTable": False,
            }
        )
    return out


def chunk_filing(
    ticker: str, fiscal_year: int, form: Optional[str]
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Resolve, parse, and chunk a single filing.

    Returns ``(filing_meta, chunks)`` where ``filing_meta`` is
    ``{"accessionNo", "company"}`` and ``chunks`` is a list of dicts matching the
    ``RetrievalChunk`` DTO shape. Prefers edgartools' table-aware
    ``chunked_document``; falls back to a section-based split when it is missing
    or empty.
    """
    entry = edgar_service._resolve(ticker, fiscal_year, form)
    filing = entry.filing
    parsed = entry.parsed
    accession = str(filing.accession_no)

    chunks = _chunk_from_chunked_document(parsed, accession)
    if not chunks:
        chunks = _chunk_from_sections(parsed, accession)

    filing_meta = {
        "accessionNo": accession,
        "company": str(filing.company),
    }
    return filing_meta, chunks
