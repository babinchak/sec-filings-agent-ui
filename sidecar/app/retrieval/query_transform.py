"""LLM query-transform stages: rewrite + HyDE, wired for inspection.

Two query-time transforms over a raw user question, both targeting a 10-K:

  * ``rewrite`` — condense the question into a tight retrieval query (better
    lexical + dense recall than a chatty question).
  * ``hyde``    — generate a short hypothetical answer passage; embedding THAT
    (not the question) is the HyDE trick — a fake answer sits closer to the real
    answer chunks in vector space than the question does.

``transform(query, mode)`` returns the inspectable artifact the Retrieval Lab
renders: original, rewritten, hydeDoc, and — crucially — which text each ranker
actually consumes (``denseQuery`` / ``lexicalQuery``). For HyDE the dense ranker
embeds the hypothetical doc while the lexical (bm25) ranker keeps the literal
question, so keyword matching isn't polluted by the LLM's invented prose.

Why a lazy Anthropic client: ``anthropic.Anthropic(...)`` reads the key eagerly,
so constructing it at import would break key-less machines (incl. CI/tests). We
defer to first use. The generation calls are INJECTABLE (``generate_fn``) so the
whole pipeline is deterministic under test with no Anthropic key + no network.

No silent fallbacks: ``rewrite`` / ``hyde`` RAISE a clear error when the key is
missing rather than degrading to the raw query.
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import TYPE_CHECKING, Any, Callable, Dict, Optional

if TYPE_CHECKING:
    from anthropic import Anthropic

# A prompt -> completion-text generator. Injected in tests; defaults to the real
# Anthropic call.
GenerateFn = Callable[[str], str]

_DEFAULT_MODEL = "claude-haiku-4-5"

_REWRITE_SYSTEM = (
    "You rewrite a user's question into a single concise search query for "
    "retrieving passages from a company's SEC Form 10-K. Keep the salient "
    "entities, financial terms, and time references; drop conversational "
    "filler. Output ONLY the rewritten query, with no preamble, quotes, or "
    "explanation."
)

_HYDE_SYSTEM = (
    "You write a short hypothetical passage (3-5 sentences) as it might appear "
    "in a company's SEC Form 10-K, answering the user's question. Write in the "
    "factual, formal register of a 10-K. Do not hedge or say you lack data; "
    "invent plausible specifics. Output ONLY the passage, with no preamble, "
    "quotes, or explanation."
)


def transform_model() -> str:
    """The pinned Anthropic transform model (env-overridable)."""
    return os.environ.get("SIDECAR_TRANSFORM_MODEL", _DEFAULT_MODEL)


def anthropic_key_set() -> bool:
    """Whether a non-empty ANTHROPIC_API_KEY is present in the environment."""
    return bool(os.environ.get("ANTHROPIC_API_KEY", ""))


@lru_cache(maxsize=1)
def _get_client() -> "Anthropic":
    """Construct (and cache) the Anthropic client lazily.

    Deferred to first use because the constructor reads the key eagerly; the key
    is read from the environment the sidecar was launched with.
    """
    import anthropic

    return anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY", ""))


def _generate(system: str, user: str, *, model: str, max_tokens: int) -> str:
    """One temperature-0 completion; returns the concatenated text content."""
    resp = _get_client().messages.create(
        model=model,
        max_tokens=max_tokens,
        temperature=0,
        system=system,
        messages=[{"role": "user", "content": user}],
    )
    parts = [
        block.text
        for block in resp.content
        if getattr(block, "type", None) == "text"
    ]
    return "".join(parts).strip()


def _require_key() -> None:
    if not anthropic_key_set():
        raise ValueError(
            "ANTHROPIC_API_KEY is not set. Add it in Settings before using "
            "query rewrite or HyDE."
        )


def rewrite(
    query: str,
    model: Optional[str] = None,
    *,
    generate_fn: Optional[GenerateFn] = None,
) -> str:
    """Rewrite ``query`` into a concise 10-K retrieval query.

    ``generate_fn`` is injectable for tests (prompt -> text); production builds
    the real Anthropic call. Requires the key only on the real path.
    """
    if not query or not query.strip():
        raise ValueError("query must be a non-empty string.")
    mdl = model or transform_model()
    if generate_fn is not None:
        return generate_fn(query).strip()
    _require_key()
    return _generate(_REWRITE_SYSTEM, query, model=mdl, max_tokens=256)


def hyde(
    query: str,
    model: Optional[str] = None,
    *,
    generate_fn: Optional[GenerateFn] = None,
) -> str:
    """Generate a short hypothetical 10-K answer passage for ``query`` (HyDE).

    ``generate_fn`` is injectable for tests (prompt -> text); production builds
    the real Anthropic call. Requires the key only on the real path.
    """
    if not query or not query.strip():
        raise ValueError("query must be a non-empty string.")
    mdl = model or transform_model()
    if generate_fn is not None:
        return generate_fn(query).strip()
    _require_key()
    return _generate(_HYDE_SYSTEM, query, model=mdl, max_tokens=512)


def transform(
    query: str,
    mode: str,
    model: Optional[str] = None,
    *,
    generate_fn: Optional[GenerateFn] = None,
) -> Dict[str, Any]:
    """Produce the inspectable transform artifact for ``mode``.

    Returns a camelCase dict matching ``RetrievalTransform``:
      * ``raw``     -> rewritten/hydeDoc/model None; denseQuery == lexicalQuery
                       == original.
      * ``rewrite`` -> rewritten set; denseQuery == lexicalQuery == rewritten.
      * ``hyde``    -> hydeDoc set; denseQuery == hydeDoc, lexicalQuery ==
                       original (bm25 keeps the literal question).

    ``rewrite`` / ``hyde`` raise a clear error if the Anthropic key is missing
    (real path); ``raw`` never calls the model.
    """
    if not query or not query.strip():
        raise ValueError("query must be a non-empty string.")

    if mode == "raw":
        return {
            "mode": "raw",
            "original": query,
            "rewritten": None,
            "hydeDoc": None,
            "denseQuery": query,
            "lexicalQuery": query,
            "model": None,
        }

    mdl = model or transform_model()

    if mode == "rewrite":
        rewritten = rewrite(query, mdl, generate_fn=generate_fn)
        return {
            "mode": "rewrite",
            "original": query,
            "rewritten": rewritten,
            "hydeDoc": None,
            "denseQuery": rewritten,
            "lexicalQuery": rewritten,
            "model": mdl,
        }

    if mode == "hyde":
        hyde_doc = hyde(query, mdl, generate_fn=generate_fn)
        return {
            "mode": "hyde",
            "original": query,
            "rewritten": None,
            "hydeDoc": hyde_doc,
            "denseQuery": hyde_doc,
            "lexicalQuery": query,
            "model": mdl,
        }

    raise ValueError(
        f"Unknown query transform mode {mode!r}; expected 'raw', 'rewrite', "
        "or 'hyde'."
    )
