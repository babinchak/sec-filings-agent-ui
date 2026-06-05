"""The curated Anthropic tool surface + an in-process dispatcher.

One Anthropic tool definition per ``AgentToolName`` in the contract. Each tool
maps to an EXISTING sidecar service function (no HTTP hop) — the same functions
the ``/edgar/*``, ``/retrieval/*`` and ``/compute/*`` routes call — and returns
two things: (a) a JSON-serializable result dict the model sees, and (b) a
one-line human summary for the trace.

Token-bounding is the whole design constraint here. The raw service DTOs are far
larger than the model needs to reason: ``list_tables`` carries a row-label
preview per table, ``search`` carries a query embedding and per-ranker
provenance. ``run_tool`` projects each DTO down to the compact fields a finance
agent actually reads, so a multi-round loop does not blow the context window.

``run_tool`` does NOT swallow errors: it validates/coerces args minimally and
lets service exceptions propagate so the loop can turn one bad call into a
``tool_result`` error block the model can route around.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from .. import compute_service
from .. import edgar_service

# --- shared tool-input fragments --------------------------------------------

# Every filing-scoped tool shares these three properties.
_FILING_PROPS: Dict[str, Any] = {
    "ticker": {
        "type": "string",
        "description": "Stock ticker symbol of the filer (e.g. 'AAPL').",
    },
    "fiscalYear": {
        "type": "integer",
        "description": "Fiscal year the filing reports on (e.g. 2022).",
    },
    "form": {
        "type": "string",
        "description": "SEC form type. Defaults to '10-K'.",
        "default": "10-K",
    },
}
_FILING_REQUIRED = ["ticker", "fiscalYear"]


def _filing_schema(
    extra_props: Optional[Dict[str, Any]] = None,
    extra_required: Optional[List[str]] = None,
) -> Dict[str, Any]:
    props = dict(_FILING_PROPS)
    if extra_props:
        props.update(extra_props)
    required = list(_FILING_REQUIRED)
    if extra_required:
        required.extend(extra_required)
    return {"type": "object", "properties": props, "required": required}


# --- the Anthropic tool definitions -----------------------------------------

AGENT_TOOLS: List[Dict[str, Any]] = [
    {
        "name": "resolve_filing",
        "description": (
            "Resolve and anchor a specific SEC filing, returning its citation "
            "metadata (company, CIK, accession number, form, filing date, "
            "period of report). ALWAYS call this (or list_tables) first to "
            "confirm the exact filing and reporting period before reading any "
            "numbers."
        ),
        "input_schema": _filing_schema(),
    },
    {
        "name": "list_tables",
        "description": (
            "Enumerate every table in one filing (shape only, NO cell values) "
            "plus the filing citation anchor. Use this to triage which table "
            "holds the figure you need before drilling in. Each entry has a "
            "stable tableId ('statement:<kind>' for parsed statements, "
            "'block:<i>' for chunked block tables)."
        ),
        "input_schema": _filing_schema(),
    },
    {
        "name": "describe_table",
        "description": (
            "Describe one table by tableId: its period columns and the FULL "
            "list of addressable row labels (the vocabulary), plus a few sample "
            "rows. Call this after list_tables to learn exactly which row label "
            "to read before fetching cells."
        ),
        "input_schema": _filing_schema(
            extra_props={
                "tableId": {
                    "type": "string",
                    "description": (
                        "Stable table id from list_tables "
                        "('statement:income_statement', 'block:3', ...)."
                    ),
                },
                "sampleRows": {
                    "type": "integer",
                    "description": "How many sample rows to include. Defaults to 5.",
                    "default": 5,
                },
            },
            extra_required=["tableId"],
        ),
    },
    {
        "name": "fetch_table",
        "description": (
            "Fetch one table's fully materialized, addressable multi-period "
            "grid (columns, periods, and every row with its cells). Use this to "
            "read the exact numbers once describe_table has told you the right "
            "row labels and period columns."
        ),
        "input_schema": _filing_schema(
            extra_props={
                "tableId": {
                    "type": "string",
                    "description": "Stable table id from list_tables.",
                },
            },
            extra_required=["tableId"],
        ),
    },
    {
        "name": "financials",
        "description": (
            "Fetch a parsed financial statement (income statement, balance "
            "sheet, or cash flow) projected to label + the fiscal-year period "
            "column. A fast path to the headline statement line items."
        ),
        "input_schema": _filing_schema(
            extra_props={
                "statement": {
                    "type": "string",
                    "enum": ["income_statement", "balance_sheet", "cash_flow"],
                    "description": "Which financial statement to fetch.",
                },
            },
            extra_required=["statement"],
        ),
    },
    {
        "name": "xbrl_query",
        "description": (
            "Query the filing's structured XBRL facts by concept and/or label, "
            "optionally filtered by dimension or period end. Use this for "
            "precise tagged values (exact concept) when a statement row is "
            "ambiguous, or to pin down a specific period."
        ),
        "input_schema": _filing_schema(
            extra_props={
                "concept": {
                    "type": "string",
                    "description": "XBRL concept name to filter by (optional).",
                },
                "label": {
                    "type": "string",
                    "description": "Human label to filter by (optional).",
                },
                "exact": {
                    "type": "boolean",
                    "description": "Whether the label match must be exact.",
                },
                "dimension": {
                    "type": "string",
                    "description": "Dimension axis to filter by (optional).",
                },
                "periodEnd": {
                    "type": "string",
                    "description": "Period-end date (YYYY-MM-DD) to filter to (optional).",
                },
            },
        ),
    },
    {
        "name": "search_filing",
        "description": (
            "Hybrid semantic + lexical search over the filing's prose (the "
            "MD&A, risk factors, business narrative, footnotes). Use this for "
            "qualitative questions or to locate where a figure is discussed. "
            "Builds the per-filing index on first use (needs VOYAGE_API_KEY)."
        ),
        "input_schema": _filing_schema(
            extra_props={
                "query": {
                    "type": "string",
                    "description": "Natural-language search query.",
                },
                "topK": {
                    "type": "integer",
                    "description": "How many hits to return. Defaults to 6.",
                    "default": 6,
                },
            },
            extra_required=["query"],
        ),
    },
    {
        "name": "compute",
        "description": (
            "Evaluate a deterministic arithmetic expression over named numeric "
            "bindings, returning the value, a human-formatted rendering, and a "
            "post-order evaluation trace. You MUST use this for EVERY arithmetic "
            "step (margins, growth, ratios, sums) — never do math in your head. "
            "Built-ins: pct_change(old,new), growth(old,new), cagr(begin,end,"
            "years), ratio(a,b), pct_of(part,whole), abs, min, max."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "expression": {
                    "type": "string",
                    "description": (
                        "The arithmetic expression, e.g. "
                        "'pct_change(revenue_2021, revenue_2022)'."
                    ),
                },
                "bindings": {
                    "type": "object",
                    "description": (
                        "Map of variable name -> number used in the expression."
                    ),
                    "additionalProperties": {"type": "number"},
                },
            },
            "required": ["expression"],
        },
    },
]


# --- the status catalog -----------------------------------------------------
# AgentToolInfo dicts for /agent/status. needsRetrieval is True only for the
# prose-search tool (the one that builds a Voyage index).

TOOL_CATALOG: List[Dict[str, Any]] = [
    {
        "name": "resolve_filing",
        "summary": "Anchor a filing and return its citation metadata.",
        "needsRetrieval": False,
    },
    {
        "name": "list_tables",
        "summary": "Enumerate every table in a filing (shape only, no cells).",
        "needsRetrieval": False,
    },
    {
        "name": "describe_table",
        "summary": "Columns + all addressable row labels for one table.",
        "needsRetrieval": False,
    },
    {
        "name": "fetch_table",
        "summary": "The fully addressable multi-period grid for one table.",
        "needsRetrieval": False,
    },
    {
        "name": "financials",
        "summary": "A parsed financial statement projected to the period column.",
        "needsRetrieval": False,
    },
    {
        "name": "xbrl_query",
        "summary": "Query structured XBRL facts by concept / label / dimension.",
        "needsRetrieval": False,
    },
    {
        "name": "search_filing",
        "summary": "Hybrid semantic + lexical search over the filing prose.",
        "needsRetrieval": True,
    },
    {
        "name": "compute",
        "summary": "Deterministic arithmetic with an inspectable evaluation trace.",
        "needsRetrieval": False,
    },
]


# --- arg coercion helpers ---------------------------------------------------


def _form(args: Dict[str, Any]) -> str:
    form = args.get("form")
    if not isinstance(form, str) or not form.strip():
        return "10-K"
    return form.strip()


def _ticker(args: Dict[str, Any]) -> str:
    ticker = args.get("ticker")
    if not isinstance(ticker, str) or not ticker.strip():
        raise ValueError("Missing required argument 'ticker'.")
    return ticker.strip()


def _fiscal_year(args: Dict[str, Any]) -> int:
    fy = args.get("fiscalYear")
    if fy is None:
        raise ValueError("Missing required argument 'fiscalYear'.")
    try:
        return int(fy)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"'fiscalYear' must be an integer, got {fy!r}.") from exc


def _required_str(args: Dict[str, Any], key: str) -> str:
    val = args.get(key)
    if not isinstance(val, str) or not val.strip():
        raise ValueError(f"Missing required argument {key!r}.")
    return val.strip()


# --- per-tool result projections (token-bounding) ---------------------------


def _resolve_filing(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    meta = edgar_service.resolve_filing(_ticker(args), _fiscal_year(args), _form(args))
    d = meta.model_dump()
    summary = f"{d['company']} {d['form']} FY{args.get('fiscalYear')} ({d['accessionNo']})"
    return d, summary


def _list_tables(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    catalog = edgar_service.list_tables(_ticker(args), _fiscal_year(args), _form(args))
    cat = catalog.model_dump()
    # Drop rowLabelsPreview + numericDensity per table to bound tokens; the model
    # learns the addressable vocabulary from describe_table, not the catalog.
    compact_tables = [
        {
            "tableId": t["tableId"],
            "title": t["title"],
            "source": t["source"],
            "section": t["section"],
            "periods": t["periods"],
            "rowCount": t["rowCount"],
            "colCount": t["colCount"],
        }
        for t in cat["tables"]
    ]
    result = {
        "filing": cat["filing"],
        "tableCount": cat["tableCount"],
        "tables": compact_tables,
    }
    return result, f"{cat['tableCount']} tables"


def _describe_table(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    sample = args.get("sampleRows")
    sample_n = 5 if sample is None else max(0, int(sample))
    schema = edgar_service.describe_table(
        _ticker(args),
        _fiscal_year(args),
        _form(args),
        _required_str(args, "tableId"),
        sample_n,
    )
    s = schema.model_dump()
    result = {
        "tableId": s["tableId"],
        "title": s["title"],
        "source": s["source"],
        "section": s["section"],
        "unit": s["unit"],
        "columns": s["columns"],
        "periods": s["periods"],
        "rowLabels": s["rowLabels"],
        "rowCount": s["rowCount"],
        "colCount": s["colCount"],
        "sampleRows": s["sampleRows"],
    }
    return result, f"{s['title']}: {s['rowCount']}x{s['colCount']}"


def _fetch_table(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    grid = edgar_service.fetch_table(
        _ticker(args),
        _fiscal_year(args),
        _form(args),
        _required_str(args, "tableId"),
    )
    g = grid.model_dump()
    result = {
        "tableId": g["tableId"],
        "title": g["title"],
        "source": g["source"],
        "section": g["section"],
        "unit": g["unit"],
        "columns": g["columns"],
        "periods": g["periods"],
        "rows": g["rows"],
        "rowCount": g["rowCount"],
        "colCount": g["colCount"],
        "truncated": g["truncated"],
    }
    return result, f"{g['title']}: {g['rowCount']}x{g['colCount']} grid"


def _financials(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    statement = _required_str(args, "statement")
    stmt = edgar_service.financials(
        _ticker(args), _fiscal_year(args), _form(args), statement
    )
    d = stmt.model_dump()
    return d, f"{statement}: {len(d['data'])} rows"


def _xbrl_query(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    res = edgar_service.xbrl_query(
        _ticker(args),
        _fiscal_year(args),
        _form(args),
        args.get("concept"),
        args.get("label"),
        args.get("exact"),
        args.get("dimension"),
        args.get("periodEnd"),
    )
    d = res.model_dump()
    return d, f"{len(d['rows'])} facts"


# Cap per-hit prose so a multi-round history (each tool_result is re-sent every
# round) stays token-bounded; the model gets the gist, not the whole chunk.
_MAX_HIT_CHARS = 800


def _truncate(text: Any, limit: int) -> Any:
    if not isinstance(text, str) or len(text) <= limit:
        return text
    return text[:limit] + "…"


def _search_filing(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    # Imported lazily so a key-less import graph never drags in the retrieval
    # stack's optional deps, and to mirror how the rest of the loop is lazy.
    from ..retrieval import service as retrieval_service

    ticker = _ticker(args)
    fiscal_year = _fiscal_year(args)
    form = _form(args)
    query = _required_str(args, "query")
    top_k = args.get("topK")
    top_k_n = 6 if top_k is None else max(1, int(top_k))

    # Ensure an index exists first (idempotent: reuses an existing index fast,
    # and a no-op reuse does not require the Voyage key). search() then requires
    # the key for the query embedding; a missing key / build failure raises a
    # RetrievalError, which we re-raise as a ValueError the loop feeds back.
    try:
        retrieval_service.build_index(ticker, fiscal_year, form, False)
        out = retrieval_service.search(
            ticker,
            fiscal_year,
            form,
            query,
            top_k_n,
            None,
            None,
            None,
            None,
        )
    except retrieval_service.RetrievalError as exc:
        raise ValueError(exc.message) from exc

    res = out.model_dump()
    hits = [
        {
            "rank": h["rank"],
            "score": h["fusedScore"],
            "sectionPath": h["chunk"]["sectionPath"],
            "text": _truncate(h["chunk"]["text"], _MAX_HIT_CHARS),
            "containsTable": h["chunk"]["containsTable"],
        }
        for h in res["hits"]
    ]
    result = {"query": query, "topK": top_k_n, "hits": hits}
    return result, f"{len(hits)} hits"


def _compute(args: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    expression = _required_str(args, "expression")
    bindings_raw = args.get("bindings") or {}
    if not isinstance(bindings_raw, dict):
        raise ValueError("'bindings' must be an object mapping names to numbers.")
    bindings: Dict[str, float] = {}
    for name, value in bindings_raw.items():
        try:
            bindings[str(name)] = float(value)
        except (TypeError, ValueError) as exc:
            raise ValueError(
                f"binding {name!r} must be a number, got {value!r}."
            ) from exc
    res = compute_service.evaluate(expression, bindings)
    d = res.model_dump()
    if d.get("error"):
        # evaluate reports user errors in-band; surface it as a tool error so the
        # model fixes its expression rather than reading a null result as a fact.
        raise ValueError(f"{expression}: {d['error']}")
    return d, f"{expression} = {d['formatted']}"


_DISPATCH = {
    "resolve_filing": _resolve_filing,
    "list_tables": _list_tables,
    "describe_table": _describe_table,
    "fetch_table": _fetch_table,
    "financials": _financials,
    "xbrl_query": _xbrl_query,
    "search_filing": _search_filing,
    "compute": _compute,
}


def run_tool(name: str, args: Dict[str, Any]) -> Tuple[Any, str]:
    """Dispatch one agent tool call to its service function.

    Returns ``(result, summary)`` where ``result`` is a JSON-serializable dict
    (the same content the model sees) and ``summary`` is a one-line human note.
    Does NOT swallow errors — the loop catches exceptions per call and turns them
    into a ``tool_result`` error block the model can route around.
    """
    handler = _DISPATCH.get(name)
    if handler is None:
        raise ValueError(f"Unknown tool {name!r}.")
    if not isinstance(args, dict):
        raise ValueError(f"Tool {name!r} expected an object of arguments.")
    return handler(args)
