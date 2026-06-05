"""The multi-round Anthropic tool-use loop — the e2e finance agent.

``run_agent`` drives a temperature-0 tool-use conversation that orchestrates the
curated agent tools (``tools.AGENT_TOOLS``) to answer a finance question strictly
from SEC filings, returning a fully inspectable trace conforming to
``AgentRunResult``.

Lazy Anthropic client, exactly like ``retrieval.judge``: ``anthropic.Anthropic``
reads the key eagerly, so constructing it at import would break key-less machines.
We defer to first use and RAISE a clear ``ValueError`` when the key is missing, so
the route can surface "set ANTHROPIC_API_KEY". The generation call is INJECTABLE
(``generate_fn``) so the loop is testable with no key and no network.

Error policy: a per-tool exception becomes a ``tool_result`` error block fed back
to the model (it routes around the tool). A MISSING KEY propagates up to the
route. Any OTHER unexpected top-level failure yields ``stopReason='error'`` with
an empty answer rather than crashing the request.
"""

from __future__ import annotations

import json
import os
import time
from functools import lru_cache
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional, Tuple

from .. import edgar_service
from ..retrieval.judge import anthropic_key_set
from .tools import AGENT_TOOLS, run_tool

if TYPE_CHECKING:
    from anthropic import Anthropic

# An injected (messages, tools, system) -> response shim for tests (no key, no
# network). Mirrors judge's GenerateJudgmentFn seam.
GenerateFn = Callable[[List[Dict[str, Any]], List[Dict[str, Any]], str], Any]

_DEFAULT_MODEL = "claude-sonnet-4-6"
DEFAULT_MAX_ROUNDS = 10
_MAX_TOKENS = 8192


def agent_model() -> str:
    """The pinned Anthropic agent model (env-overridable), read at call time.

    Mirrors retrieval.judge.judge_model() and the other LLM modules' lazy-accessor
    pattern rather than baking the env read into an import-time module constant.
    """
    return os.environ.get("SIDECAR_AGENT_MODEL", _DEFAULT_MODEL)

_SYSTEM = (
    "You are a meticulous financial-analyst agent. You answer questions STRICTLY "
    "from SEC filings using ONLY the provided tools — never from memory or "
    "outside knowledge.\n\n"
    "Method:\n"
    "1. ALWAYS anchor a filing first (resolve_filing, or list_tables) to get the "
    "company, accession number, and the EXACT period columns before you read any "
    "number. Never assume which fiscal period a figure belongs to.\n"
    "2. Use the progressive table ladder: list_tables to find the right table -> "
    "describe_table to learn its addressable row labels and period columns -> "
    "fetch_table to read the exact cells. Use financials for headline statement "
    "lines and xbrl_query for precise tagged facts. Use search_filing for "
    "qualitative or narrative questions.\n"
    "3. ALWAYS use the compute tool for EVERY arithmetic step — margins, growth "
    "rates, ratios, sums, differences. NEVER do arithmetic in your head; bind the "
    "grounded numbers you read and let compute evaluate. A figure you computed "
    "yourself is not trustworthy.\n"
    "4. CITE your work: name the company, form, fiscal period, and accession "
    "number, and the specific table/row or XBRL concept each number came from.\n"
    "5. If the data is NOT in the filing, say so plainly and do not guess.\n\n"
    "Keep the final answer concise, grounded, and in Markdown. When you have "
    "enough to answer, stop calling tools and write the answer."
)


@lru_cache(maxsize=1)
def _get_client() -> "Anthropic":
    """Construct (and cache) the Anthropic client lazily (key read eagerly)."""
    import anthropic

    return anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY", ""))


def _require_key() -> None:
    if not anthropic_key_set():
        raise ValueError(
            "ANTHROPIC_API_KEY is not set. Add it in Settings before using "
            "the agent."
        )


def _initial_user_message(
    question: str,
    ticker: Optional[str],
    fiscal_year: Optional[int],
    form: Optional[str],
) -> str:
    lines = [question.strip()]
    if ticker and str(ticker).strip():
        form_name = (form or "10-K").strip() or "10-K"
        fy = f"FY{fiscal_year}" if fiscal_year is not None else "FY(unspecified)"
        lines.append("")
        lines.append(
            f"Filing hint: {str(ticker).strip().upper()} {form_name} {fy} "
            "(use this unless the question implies another)."
        )
    return "\n".join(lines)


def _block_attr(block: Any, name: str, default: Any = None) -> Any:
    return getattr(block, name, default)


def _serialize_assistant_content(content: Any) -> List[Dict[str, Any]]:
    """Turn the SDK's assistant content blocks into plain dicts for the history.

    Tests inject lightweight stand-in blocks; the real SDK returns typed blocks.
    Either way we reduce to the two block kinds the API round-trips: text and
    tool_use.
    """
    out: List[Dict[str, Any]] = []
    for block in content:
        btype = _block_attr(block, "type")
        if btype == "text":
            out.append({"type": "text", "text": _block_attr(block, "text", "")})
        elif btype == "tool_use":
            out.append(
                {
                    "type": "tool_use",
                    "id": _block_attr(block, "id", ""),
                    "name": _block_attr(block, "name", ""),
                    "input": dict(_block_attr(block, "input", {}) or {}),
                }
            )
    return out


# Every filing-scoped tool (all but compute) names a filing via
# ticker/fiscalYear/form. We resolve the DISTINCT ones the agent actually touched
# into the trace's citation anchors at the end of the run, so a run that read
# numbers via fetch_table/financials/xbrl_query (without ever calling
# resolve_filing or list_tables) is still cited.
_FILING_SCOPED = frozenset(
    {
        "resolve_filing",
        "list_tables",
        "describe_table",
        "fetch_table",
        "financials",
        "xbrl_query",
        "search_filing",
    }
)


def _ref_from_args(a: Dict[str, Any]) -> Optional[Tuple[str, int, str]]:
    """Coerce a filing ref (ticker, fiscalYear, form) out of tool args, or None."""
    tk = a.get("ticker")
    fy = a.get("fiscalYear")
    if not isinstance(tk, str) or not tk.strip() or fy is None:
        return None
    try:
        fy_int = int(fy)
    except (TypeError, ValueError):
        return None
    fm = a.get("form")
    fm = fm.strip() if isinstance(fm, str) and fm.strip() else "10-K"
    return (tk.strip().upper(), fy_int, fm)


def run_agent(
    question: str,
    ticker: Optional[str] = None,
    fiscal_year: Optional[int] = None,
    form: Optional[str] = None,
    max_rounds: Optional[int] = None,
    model: Optional[str] = None,
    *,
    generate_fn: Optional[GenerateFn] = None,
) -> Dict[str, Any]:
    """Run the tool-use loop over one finance question -> an AgentRunResult dict.

    ``generate_fn`` is the test seam: ``(messages, tools, system) -> response``
    with NO key and NO network. On the real path the Anthropic key is required
    and a missing key RAISES (the route surfaces it). Returns a dict with EXACT
    camelCase keys matching the ``AgentRunResult`` contract.
    """
    mdl = model or agent_model()
    rounds_cap = max_rounds if (max_rounds and max_rounds > 0) else DEFAULT_MAX_ROUNDS

    start = time.perf_counter()
    steps: List[Dict[str, Any]] = []
    filings: List[Dict[str, Any]] = []
    seen_accessions: set[str] = set()
    touched_refs: Dict[Tuple[str, int, str], None] = {}
    input_tokens = 0
    output_tokens = 0
    answer = ""
    stop_reason: str = "max_steps"
    error: Optional[str] = None
    rounds = 0

    def _result(stop: str) -> Dict[str, Any]:
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        return {
            "question": question,
            "model": mdl,
            "answer": answer,
            "steps": steps,
            "filings": filings,
            "stopReason": stop,
            "rounds": rounds,
            "maxRounds": rounds_cap,
            "usage": {"inputTokens": input_tokens, "outputTokens": output_tokens},
            "elapsedMs": elapsed_ms,
            "error": error,
        }

    def _finalize_filings() -> None:
        """Resolve the distinct filings the agent touched into citation anchors.

        Best-effort: only resolve_filing/list_tables results carry filing meta,
        so resolving the touched refs here means a run that read numbers via
        fetch_table/financials/xbrl_query is still cited, deduped by accession.
        Failures are swallowed — a citation is a nicety, not worth failing over.
        """
        for tk, fy, fm in touched_refs:
            try:
                meta = edgar_service.resolve_filing(tk, fy, fm)
            except Exception:  # noqa: BLE001 - citation backfill is best-effort
                continue
            d = meta.model_dump()
            acc = d.get("accessionNo")
            if acc and acc not in seen_accessions:
                seen_accessions.add(acc)
                filings.append(d)

    # Missing key must propagate (matches judge) — do NOT wrap this in the
    # stopReason='error' guard below.
    if generate_fn is None:
        _require_key()

    def _generate(messages: List[Dict[str, Any]]) -> Any:
        if generate_fn is not None:
            return generate_fn(messages, AGENT_TOOLS, _SYSTEM)
        return _get_client().messages.create(
            model=mdl,
            max_tokens=_MAX_TOKENS,
            temperature=0,
            system=_SYSTEM,
            messages=messages,
            tools=AGENT_TOOLS,
        )

    try:
        messages: List[Dict[str, Any]] = [
            {
                "role": "user",
                "content": _initial_user_message(question, ticker, fiscal_year, form),
            }
        ]

        for _ in range(rounds_cap):
            rounds += 1
            resp = _generate(messages)

            usage = _block_attr(resp, "usage")
            if usage is not None:
                input_tokens += int(_block_attr(usage, "input_tokens", 0) or 0)
                output_tokens += int(_block_attr(usage, "output_tokens", 0) or 0)

            content = list(_block_attr(resp, "content", []) or [])

            # Record assistant text blocks for THIS turn (and capture them for a
            # possible final answer).
            turn_texts: List[str] = []
            for block in content:
                if _block_attr(block, "type") == "text":
                    text = _block_attr(block, "text", "") or ""
                    turn_texts.append(text)
                    steps.append({"kind": "message", "text": text})

            # Round-trip the assistant turn into the running history.
            messages.append(
                {"role": "assistant", "content": _serialize_assistant_content(content)}
            )

            sr = _block_attr(resp, "stop_reason")
            if sr != "tool_use":
                # Only a clean end_turn/stop_sequence is a real answer. A
                # max_tokens (or any other non-tool_use) stop means the turn was
                # CUT OFF mid-stream — surface that as an incomplete run rather
                # than a green 'answered' over a partial or empty answer.
                answer = "\n\n".join(t for t in turn_texts if t).strip()
                stop_reason = (
                    "answered" if sr in ("end_turn", "stop_sequence") else "max_steps"
                )
                break

            # Execute every tool_use block in this turn; collect tool_result
            # blocks for one consolidated user message.
            tool_results: List[Dict[str, Any]] = []
            for block in content:
                if _block_attr(block, "type") != "tool_use":
                    continue
                call_id = _block_attr(block, "id", "")
                name = _block_attr(block, "name", "")
                tool_args = dict(_block_attr(block, "input", {}) or {})

                t0 = time.perf_counter()
                try:
                    result, summary = run_tool(name, tool_args)
                    duration_ms = int((time.perf_counter() - t0) * 1000)
                    tool_results.append(
                        {
                            "type": "tool_result",
                            "tool_use_id": call_id,
                            "content": json.dumps(result, default=str),
                        }
                    )
                    steps.append(
                        {
                            "kind": "tool",
                            "callId": call_id,
                            "tool": name,
                            "args": tool_args,
                            "ok": True,
                            "durationMs": duration_ms,
                            "summary": summary,
                            "result": result,
                            "error": None,
                        }
                    )
                    if name in _FILING_SCOPED:
                        ref = _ref_from_args(tool_args)
                        if ref is not None:
                            touched_refs[ref] = None
                except Exception as exc:  # noqa: BLE001 - feed back as a tool error
                    duration_ms = int((time.perf_counter() - t0) * 1000)
                    message = str(exc)
                    tool_results.append(
                        {
                            "type": "tool_result",
                            "tool_use_id": call_id,
                            "content": message,
                            "is_error": True,
                        }
                    )
                    steps.append(
                        {
                            "kind": "tool",
                            "callId": call_id,
                            "tool": name,
                            "args": tool_args,
                            "ok": False,
                            "durationMs": duration_ms,
                            "summary": f"error: {message}",
                            "result": None,
                            "error": message,
                        }
                    )

            if not tool_results:
                # stop_reason said tool_use but the turn carried no tool_use block
                # (a degenerate/malformed turn). Don't POST an empty user content
                # array — the API rejects it; surface what we have instead.
                answer = "\n\n".join(t for t in turn_texts if t).strip()
                stop_reason = "answered" if answer else "max_steps"
                break

            messages.append({"role": "user", "content": tool_results})
        else:
            # Ran the full round cap without a terminal turn.
            last_text = next(
                (s["text"] for s in reversed(steps) if s.get("kind") == "message"), ""
            )
            answer = last_text or ""
            stop_reason = "max_steps"

        _finalize_filings()
        return _result(stop_reason)

    except Exception as exc:  # noqa: BLE001 - unexpected top-level failure
        error = str(exc)
        answer = ""
        return _result("error")
