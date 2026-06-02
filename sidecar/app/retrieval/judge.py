"""LLM-as-judge over a retrieval result, wired for inspection.

Given a user QUERY and the TEXT of the chunks a hybrid search returned, an
Anthropic model grades how well the retrieval lines up with the question. The
retrieval scores (dense / lexical / fused / rerank) are deliberately WITHHELD
from the judge: the verdict must come from the chunk content vs. the query, not
from the very ranking we are trying to evaluate — feeding the scores back in
would make the judgment circular and biased toward "the top hit must be best".

What this grades: APPARENT relevance and answerability — does each passage look
on-topic, and do the passages COLLECTIVELY look sufficient to answer the query.
What it does NOT grade: factual correctness. There is no gold answer here, so a
chunk that reads as relevant while quietly citing the wrong fiscal period,
business segment, or entity can still be graded relevant. Treat the output as
intuition-building, not ground truth (see ``_CAVEAT``).

Why a lazy Anthropic client: ``anthropic.Anthropic(...)`` reads the key eagerly,
so constructing it at import would break key-less machines (incl. CI/tests). We
defer to first use. The generation call is INJECTABLE (``judge_fn``) so the whole
pipeline is deterministic under test with no Anthropic key + no network.

No silent fallbacks: ``judge`` RAISES a clear error when the key is missing on
the real path rather than returning a fabricated/empty judgment.
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional

if TYPE_CHECKING:
    from anthropic import Anthropic

# An assembled-input dict -> raw-judgment dict generator. Injected in tests;
# defaults to the real Anthropic tool-use call.
GenerateJudgmentFn = Callable[[Dict[str, Any]], Dict[str, Any]]

_DEFAULT_MODEL = "claude-sonnet-4-6"

_GRADES = ("relevant", "partial", "off_topic")
_ANSWERABLE = ("yes", "partial", "no")
_QUALITIES = ("good", "fair", "poor")

_CAVEAT = (
    "This is an LLM's opinion on apparent relevance and answerability — not a "
    "check of factual correctness. With no gold answer, a chunk that looks "
    "relevant but cites the wrong period, segment, or entity can still be "
    "graded relevant. Use it to build intuition, not as ground truth."
)

_JUDGE_SYSTEM = (
    "You are evaluating how well retrieved passages from a company's SEC Form "
    "10-K line up with a user's query. You are NOT given the retrieval scores "
    "or the true ranking quality, and you must judge each passage by its "
    "CONTENT ONLY — do NOT assume a higher-ranked or earlier hit is more "
    "relevant.\n\n"
    "For EACH hit, grade its relevance to the query as exactly one of "
    '"relevant", "partial", or "off_topic". Be skeptical: a passage that '
    "superficially matches but is about the wrong fiscal period, the wrong "
    "business segment, or a different entity should be downgraded, and the "
    "reason should say so. Give a one-line reason per hit.\n\n"
    'Then assess the overall "answerable" verdict as exactly one of "yes", '
    '"partial", or "no" — whether the returned passages COLLECTIVELY look '
    'sufficient to answer the query. Provide a short prose "summary", and '
    '"missing": what (if anything) is missing to fully answer the query (an '
    "empty string if nothing notable is missing).\n\n"
    "You do NOT have the gold answer, so judge APPARENT relevance and "
    "answerability, not factual correctness.\n\n"
    "When a query transform was applied, also assess it via the submit tool's "
    '"transform" field. For HyDE: whether the hypothetical answer document is '
    "well-formed, written in the factual 10-K register, and the right shape to "
    "retrieve real answer chunks; FLAG any fabricated specifics (invented "
    "numbers or names) that could mislead dense retrieval. For rewrite: whether "
    "it preserved the query intent and improved retrievability. Report a "
    'quality of "good", "fair", or "poor" plus a comment. If the mode is '
    '"raw", set transform to null.\n\n'
    "Always call the submit_judgment tool, and grade every hit listed."
)

_JUDGE_TOOL: Dict[str, Any] = {
    "name": "submit_judgment",
    "description": (
        "Submit the structured judgment of how well the retrieved 10-K "
        "passages answer the user's query."
    ),
    "input_schema": {
        "type": "object",
        "properties": {
            "answerable": {
                "type": "string",
                "enum": list(_ANSWERABLE),
                "description": (
                    "Whether the returned passages collectively look sufficient "
                    "to answer the query."
                ),
            },
            "summary": {
                "type": "string",
                "description": "Short prose summary of the retrieval quality.",
            },
            "missing": {
                "type": "string",
                "description": (
                    "What (if anything) is missing to fully answer the query; "
                    "empty string if nothing notable."
                ),
            },
            "hits": {
                "type": "array",
                "description": "Per-hit relevance grades, one per listed hit.",
                "items": {
                    "type": "object",
                    "properties": {
                        "rank": {"type": "integer"},
                        "chunkId": {"type": "string"},
                        "grade": {
                            "type": "string",
                            "enum": list(_GRADES),
                        },
                        "reason": {"type": "string"},
                    },
                    "required": ["rank", "chunkId", "grade", "reason"],
                },
            },
            "transform": {
                "type": ["object", "null"],
                "description": (
                    "Assessment of the applied query transform, or null when "
                    "the mode is 'raw'."
                ),
                "properties": {
                    "quality": {
                        "type": "string",
                        "enum": list(_QUALITIES),
                    },
                    "comment": {"type": "string"},
                },
                "required": ["quality", "comment"],
            },
        },
        "required": ["answerable", "summary", "missing", "hits"],
    },
}


def judge_model() -> str:
    """The pinned Anthropic judge model (env-overridable)."""
    return os.environ.get("SIDECAR_JUDGE_MODEL", _DEFAULT_MODEL)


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


def _require_key() -> None:
    if not anthropic_key_set():
        raise ValueError(
            "ANTHROPIC_API_KEY is not set. Add it in Settings before using "
            "the retrieval judge."
        )


def _render_user_text(input_dict: Dict[str, Any]) -> str:
    """Render the judge's user message deterministically (NO scores)."""
    query = input_dict["query"]
    mode = input_dict["mode"]
    lines: List[str] = []
    lines.append("# Query")
    lines.append(query)
    lines.append("")

    if mode != "raw":
        lines.append(f"# Query transform: {mode}")
        if mode == "rewrite" and input_dict.get("rewritten"):
            lines.append("Rewritten query:")
            lines.append(str(input_dict["rewritten"]))
        elif mode == "hyde" and input_dict.get("hydeDoc"):
            lines.append("Hypothetical answer document (HyDE):")
            lines.append(str(input_dict["hydeDoc"]))
        lines.append("")

    lines.append("# Retrieved hits")
    lines.append(
        "Grade every hit below by its content only. No retrieval scores are "
        "shown on purpose."
    )
    lines.append("")
    for hit in input_dict["hits"]:
        section = " > ".join(hit.get("sectionPath") or [])
        table_marker = " (contains table)" if hit.get("containsTable") else ""
        header = f"## Hit {hit['rank']} — chunkId {hit['chunkId']}"
        if section:
            header += f" — {section}"
        header += table_marker
        lines.append(header)
        lines.append(str(hit.get("text", "")))
        lines.append("")

    return "\n".join(lines).strip()


def _real_judge(input_dict: Dict[str, Any], *, model: str) -> Dict[str, Any]:
    """One temperature-0 tool-use call; returns the structured judgment dict."""
    user_text = _render_user_text(input_dict)
    resp = _get_client().messages.create(
        model=model,
        max_tokens=2048,
        temperature=0,
        system=_JUDGE_SYSTEM,
        messages=[{"role": "user", "content": user_text}],
        tools=[_JUDGE_TOOL],
        tool_choice={"type": "tool", "name": "submit_judgment"},
    )
    for block in resp.content:
        if getattr(block, "type", None) == "tool_use":
            return dict(block.input)
    raise ValueError("Judge model returned no structured judgment.")


def _coerce_enum(value: Any, allowed: tuple, default: str) -> str:
    if isinstance(value, str) and value in allowed:
        return value
    return default


def _normalize_hits(
    raw_hits: Any, input_hits: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    """Coerce model hit grades; carry rank/chunkId through from input hits.

    The model may omit or mangle rank/chunkId. We align by chunkId when present,
    else by position, falling back to the input hit's own rank/chunkId so the
    output always corresponds to a real retrieved hit.
    """
    raw_list = list(raw_hits) if isinstance(raw_hits, (list, tuple)) else []
    by_chunk = {h["chunkId"]: h for h in input_hits}
    normalized: List[Dict[str, Any]] = []

    for i, input_hit in enumerate(input_hits):
        raw = raw_list[i] if i < len(raw_list) else {}
        if not isinstance(raw, dict):
            raw = {}
        # Prefer matching the raw entry by chunkId when the model supplied one
        # that maps to a real input hit; otherwise stay positional.
        raw_chunk_id = raw.get("chunkId")
        if raw_chunk_id in by_chunk and raw_chunk_id != input_hit["chunkId"]:
            matched = next(
                (r for r in raw_list if isinstance(r, dict)
                 and r.get("chunkId") == input_hit["chunkId"]),
                None,
            )
            if matched is not None:
                raw = matched

        normalized.append(
            {
                "rank": input_hit["rank"],
                "chunkId": input_hit["chunkId"],
                "grade": _coerce_enum(raw.get("grade"), _GRADES, "partial"),
                "reason": str(raw.get("reason", "")),
            }
        )
    return normalized


def _normalize(
    raw: Dict[str, Any], *, mode: str, input_hits: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """Coerce the model's raw judgment into the locked, well-typed shape."""
    answerable = _coerce_enum(raw.get("answerable"), _ANSWERABLE, "partial")
    summary = str(raw.get("summary", ""))
    missing = str(raw.get("missing") or "")
    hits = _normalize_hits(raw.get("hits"), input_hits)

    transform: Optional[Dict[str, Any]]
    if mode == "raw":
        # Force null regardless of what the model returned.
        transform = None
    else:
        raw_transform = raw.get("transform")
        if not isinstance(raw_transform, dict):
            raw_transform = {}
        transform = {
            "mode": mode,
            "quality": _coerce_enum(
                raw_transform.get("quality"), _QUALITIES, "fair"
            ),
            "comment": str(raw_transform.get("comment", "")),
        }

    return {
        "answerable": answerable,
        "summary": summary,
        "missing": missing,
        "hits": hits,
        "transform": transform,
    }


def _compose_markdown(
    *,
    query: str,
    model: str,
    answerable: str,
    summary: str,
    missing: str,
    hits: List[Dict[str, Any]],
    transform: Optional[Dict[str, Any]],
) -> str:
    """Render the human-facing markdown deterministically from normalized fields."""
    lines: List[str] = []
    lines.append("## Retrieval judgment")
    lines.append("")
    lines.append(f"**Query:** {query}")
    lines.append(f"**Model:** {model}")
    lines.append(f"**Answerable:** {answerable}")
    lines.append("")
    if summary:
        lines.append(summary)
        lines.append("")
    lines.append(f"**Missing:** {missing if missing else 'nothing notable'}")
    lines.append("")

    lines.append("### Per-hit relevance")
    if hits:
        for hit in hits:
            lines.append(
                f"- **#{hit['rank']}** `{hit['grade']}` — {hit['reason']}"
            )
    else:
        lines.append("- (no hits)")
    lines.append("")

    if transform is not None:
        label = "HyDE" if transform["mode"] == "hyde" else "Rewrite"
        lines.append(f"### Transform ({label}) — {transform['quality']}")
        if transform["comment"]:
            lines.append(transform["comment"])
        lines.append("")

    lines.append("---")
    lines.append(f"*{_CAVEAT}*")

    return "\n".join(lines).strip()


def judge(
    query: str,
    mode: str,
    rewritten: Optional[str],
    hydeDoc: Optional[str],
    hits: List[Dict[str, Any]],
    model: Optional[str] = None,
    *,
    judge_fn: Optional[GenerateJudgmentFn] = None,
) -> Dict[str, Any]:
    """Grade a retrieval result, returning a camelCase ``RetrievalJudgment`` dict.

    ``hits`` is a list of dicts (already converted by the service), each with
    ``rank`` / ``chunkId`` / ``sectionPath`` / ``containsTable`` / ``text``.

    ``judge_fn`` is injectable for tests (assembled-input dict -> raw-judgment
    dict) and requires NO Anthropic key; production builds the real tool-use
    call and RAISES if the key is missing. Returns the FULL camelCase dict with
    keys: query, model, answerable, summary, missing, hits, transform, markdown,
    caveat.
    """
    if not query or not query.strip():
        raise ValueError("query must be a non-empty string.")

    mdl = model or judge_model()

    # A transform mode with no actual transform text is effectively raw — don't
    # render a bare transform header or ask the judge to assess a transform it
    # was shown nothing about (which would synthesize a meaningless verdict).
    effective_mode = mode
    if mode == "rewrite" and not (rewritten and str(rewritten).strip()):
        effective_mode = "raw"
    elif mode == "hyde" and not (hydeDoc and str(hydeDoc).strip()):
        effective_mode = "raw"

    input_dict: Dict[str, Any] = {
        "query": query,
        "mode": effective_mode,
        "rewritten": rewritten,
        "hydeDoc": hydeDoc,
        "hits": [
            {
                "rank": h["rank"],
                "chunkId": h["chunkId"],
                "sectionPath": h.get("sectionPath") or [],
                "containsTable": bool(h.get("containsTable")),
                "text": h.get("text", ""),
            }
            for h in hits
        ],
    }

    if judge_fn is not None:
        raw = judge_fn(input_dict)
    else:
        _require_key()
        raw = _real_judge(input_dict, model=mdl)

    if not isinstance(raw, dict):
        raise ValueError("Judge model returned no structured judgment.")

    normalized = _normalize(raw, mode=effective_mode, input_hits=input_dict["hits"])

    markdown = _compose_markdown(
        query=query,
        model=mdl,
        answerable=normalized["answerable"],
        summary=normalized["summary"],
        missing=normalized["missing"],
        hits=normalized["hits"],
        transform=normalized["transform"],
    )

    return {
        "query": query,
        "model": mdl,
        "answerable": normalized["answerable"],
        "summary": normalized["summary"],
        "missing": normalized["missing"],
        "hits": normalized["hits"],
        "transform": normalized["transform"],
        "markdown": markdown,
        "caveat": _CAVEAT,
    }
