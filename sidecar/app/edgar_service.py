"""edgartools wrappers + an in-process cache of parsed filing objects.

A parsed filing (``filing.obj()`` -> a TenK/TenQ rich object) is expensive to
produce, so we cache both the ``Filing`` handle and the parsed object keyed by
``(ticker.upper(), fiscalYear, form)``. Repeat calls for the same filing reuse
the parse, which is what makes the EDGAR Tools page snappy after the first hit.

Every public helper raises ``EdgarError`` with a human-readable message and an
HTTP status code; ``routes_edgar`` translates that into an ``HTTPException``.
"""

from __future__ import annotations

import io
import math
import re
import threading
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from edgar import Company, search_filings, set_identity
from rich.console import Console

from . import models

# Cap constants (keep payloads small for IPC + the renderer).
BUSINESS_PREVIEW_CHARS = 300
ITEM_PREVIEW_CHARS = 220
GREP_MATCH_CAP = 20
FINANCIAL_ROW_CAP = 50
XBRL_ROW_CAP = 60

# Table-tool caps (progressive-disclosure table ladder).
TABLE_CATALOG_CAP = 200  # max block tables enumerated in the catalog
TABLE_ROW_CAP = 200      # max rows materialized per table
TABLE_COL_CAP = 12       # max data/period columns
ROW_LABEL_PREVIEW = 8    # rowLabelsPreview length
SAMPLE_ROWS_DEFAULT = 3  # describe_table default sampleRows
SAMPLE_ROWS_CAP = 10     # describe_table max sampleRows
CELL_TEXT_CAP = 80       # truncate a cell text to this many chars

_STATEMENT_KINDS = ["income_statement", "balance_sheet", "cash_flow"]
_STATEMENT_TITLES = {
    "income_statement": "Income Statement",
    "balance_sheet": "Balance Sheet",
    "cash_flow": "Cash Flow Statement",
}

# Columns edgartools' financials.to_dataframe() interleaves with the real period
# columns — XBRL metadata, NOT fiscal periods. Filtered out of a statement grid.
_NON_PERIOD_COLS = {
    "label",
    "dimension",
    "concept",
    "standard_concept",
    "level",
    "abstract",
    "is_breakdown",
    "dimension_axis",
    "dimension_member",
    "dimension_member_label",
    "dimension_label",
    "units",
    "decimals",
}


class EdgarError(Exception):
    """A lookup/parse failure that maps to an HTTP error response."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass
class _CacheEntry:
    filing: Any  # edgar.Filing handle
    parsed: Any  # the parsed obj() (TenK/TenQ/...)


_CACHE: Dict[Tuple[str, int, str], _CacheEntry] = {}
_CACHE_LOCK = threading.Lock()


def set_edgar_identity(identity: str) -> None:
    """Identify our traffic to the SEC once at startup (no-op if empty)."""
    if identity:
        set_identity(identity)


def _resolve(ticker: str, fiscal_year: int, form: Optional[str]) -> _CacheEntry:
    """Find the filing covering ``fiscal_year`` and parse it (cached).

    Resolution mirrors the engine demo: fetch the company's filings for
    ``form`` across ``[fiscal_year, fiscal_year + 1]`` (the report covering a
    fiscal year is typically *filed* the following calendar year), then pick the
    candidate whose ``period_of_report`` starts with the fiscal year.
    """
    form_name = (form or "10-K").strip() or "10-K"
    key = (ticker.upper(), fiscal_year, form_name)

    with _CACHE_LOCK:
        cached = _CACHE.get(key)
        if cached is not None:
            return cached

    try:
        company = Company(ticker.upper())
    except Exception as exc:  # noqa: BLE001 - surface as a clean 404
        raise EdgarError(f"Could not look up company '{ticker}': {exc}", 404) from exc

    if company is None:
        raise EdgarError(f"No company found for ticker '{ticker}'.", 404)

    try:
        filings = company.get_filings(form=form_name, year=[fiscal_year, fiscal_year + 1])
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(
            f"Failed to fetch {form_name} filings for {ticker}: {exc}", 400
        ) from exc

    candidates = list(filings) if filings is not None else []
    if not candidates:
        raise EdgarError(
            f"No {form_name} filings found for {ticker} covering fiscal years "
            f"{fiscal_year} or {fiscal_year + 1}.",
            404,
        )

    filing = next(
        (
            x
            for x in candidates
            if str(x.period_of_report).startswith(str(fiscal_year))
        ),
        None,
    )
    if filing is None:
        periods = ", ".join(sorted({str(x.period_of_report) for x in candidates}))
        raise EdgarError(
            f"No {form_name} for {ticker} with period_of_report in fiscal year "
            f"{fiscal_year}. Available periods: {periods}.",
            404,
        )

    try:
        parsed = filing.obj()
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(
            f"Failed to parse the {form_name} for {ticker} {fiscal_year}: {exc}", 400
        ) from exc

    entry = _CacheEntry(filing=filing, parsed=parsed)
    with _CACHE_LOCK:
        _CACHE[key] = entry
    return entry


def _candidate_to_model(x: Any) -> models.LiveFilingCandidate:
    return models.LiveFilingCandidate(
        form=str(x.form),
        accessionNo=str(x.accession_no),
        filingDate=str(x.filing_date),
        periodOfReport=str(x.period_of_report),
    )


def _meta_from_filing(filing: Any) -> models.LiveFilingMeta:
    return models.LiveFilingMeta(
        company=str(filing.company),
        cik=str(filing.cik),
        accessionNo=str(filing.accession_no),
        form=str(filing.form),
        filingDate=str(filing.filing_date),
        periodOfReport=str(filing.period_of_report),
        primaryDocument=str(filing.primary_document),
        url=str(filing.url),
    )


# ---------------------------------------------------------------------------
# Capability wrappers (one per EdgarLiveApi method)
# ---------------------------------------------------------------------------


def list_filings(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    years: Optional[List[int]],
) -> List[models.LiveFilingCandidate]:
    form_name = (form or "10-K").strip() or "10-K"
    year_list = years if years else [fiscal_year, fiscal_year + 1]
    try:
        company = Company(ticker.upper())
        filings = company.get_filings(form=form_name, year=year_list)
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(
            f"Failed to list {form_name} filings for {ticker}: {exc}", 400
        ) from exc
    candidates = list(filings) if filings is not None else []
    if not candidates:
        raise EdgarError(
            f"No {form_name} filings found for {ticker} in years {year_list}.", 404
        )
    return [_candidate_to_model(x) for x in candidates]


def resolve_filing(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveFilingMeta:
    entry = _resolve(ticker, fiscal_year, form)
    return _meta_from_filing(entry.filing)


def metadata(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveFilingMeta:
    # Same shape as resolveFiling; resolution is the work that matters.
    return resolve_filing(ticker, fiscal_year, form)


def render_summary(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveRenderSummary:
    entry = _resolve(ticker, fiscal_year, form)
    filing = entry.filing
    text = filing.text() or ""
    markdown = filing.markdown() or ""
    html = filing.html() or ""
    headings = [
        ln.strip() for ln in markdown.splitlines() if ln.strip().startswith("#")
    ][:12]
    return models.LiveRenderSummary(
        textLen=len(text),
        markdownLen=len(markdown),
        htmlLen=len(html),
        markdownHeadings=headings,
    )


def sections(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveSections:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    business = _safe_str(getattr(parsed, "business", "") or "")
    risk = _safe_str(getattr(parsed, "risk_factors", "") or "")
    mdna = _safe_str(getattr(parsed, "management_discussion", "") or "")
    return models.LiveSections(
        businessChars=len(business),
        riskFactorsChars=len(risk),
        mdnaChars=len(mdna),
        businessPreview=business[:BUSINESS_PREVIEW_CHARS],
    )


def items(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveItems:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    raw = getattr(parsed, "items", None) or []
    labels = sorted({str(i) for i in raw})
    return models.LiveItems(items=labels)


def item(ticker: str, fiscal_year: int, form: Optional[str], label: str) -> models.LiveItem:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    try:
        text = _safe_str(parsed[label] or "")
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"Item '{label}' not found in this filing: {exc}", 404) from exc
    if not text:
        raise EdgarError(f"Item '{label}' is empty or not present in this filing.", 404)
    return models.LiveItem(
        label=label,
        length=len(text),
        preview=text[:ITEM_PREVIEW_CHARS],
    )


def structure(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveStructure:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    try:
        renderable = parsed.get_structure()
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"Could not infer document structure: {exc}", 400) from exc
    buf = io.StringIO()
    Console(file=buf, width=78, no_color=True).print(renderable)
    return models.LiveStructure(text=buf.getvalue())


def grep(ticker: str, fiscal_year: int, form: Optional[str], query: str) -> models.LiveGrep:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    try:
        res = parsed.grep(query)
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"grep('{query}') failed: {exc}", 400) from exc
    raw_matches = list(getattr(res, "matches", []) or [])
    snippets = [
        models.LiveGrepMatch(snippet=str(m)[:ITEM_PREVIEW_CHARS])
        for m in raw_matches[:GREP_MATCH_CAP]
    ]
    return models.LiveGrep(query=query, matchCount=len(raw_matches), matches=snippets)


def _pick_period_column(df: Any, fiscal_year: int) -> Optional[str]:
    """Pick the period column for ``fiscal_year`` (e.g. '2022-12-31 (FY)').

    Prefer a column whose name starts with the fiscal year AND contains '(FY)';
    fall back to the first column that is not 'label' or 'dimension'.
    """
    cols = [str(c) for c in df.columns]
    fy = str(fiscal_year)
    for c in cols:
        if c.startswith(fy) and "(FY)" in c:
            return c
    for c in cols:
        if c.startswith(fy):
            return c
    for c in cols:
        if c not in ("label", "dimension"):
            return c
    return None


def _statement_df(parsed: Any, statement: str) -> Any:
    fin = getattr(parsed, "financials", None)
    if fin is None:
        raise EdgarError("This filing exposes no financial statements.", 404)
    # Map the contract's StatementKind to the actual edgartools method name.
    # edgartools 5.x exposes income_statement/balance_sheet directly, but its
    # cash-flow method is named 'cash_flow_statement' (no 'cash_flow' attr).
    method_name = {
        "income_statement": "income_statement",
        "balance_sheet": "balance_sheet",
        "cash_flow": "cash_flow_statement",
    }.get(statement, statement)
    method = getattr(fin, method_name, None)
    if method is None:
        raise EdgarError(f"Unknown statement '{statement}'.", 400)
    try:
        stmt = method()
        if stmt is None:
            raise EdgarError(f"No {statement} available for this filing.", 404)
        df = stmt.to_dataframe()
    except EdgarError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"Failed to build {statement}: {exc}", 400) from exc
    return df


def financials(
    ticker: str, fiscal_year: int, form: Optional[str], statement: str
) -> models.LiveFinancialStatement:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    df = _statement_df(parsed, statement)
    period_col = _pick_period_column(df, fiscal_year)
    if period_col is None:
        raise EdgarError(
            f"Could not determine a period column for {statement}.", 400
        )

    rows: List[models.LiveFinancialRow] = []
    has_dimension = "dimension" in df.columns
    for _, r in df.iterrows():
        value = _to_float(r.get(period_col))
        if value is None:
            continue
        dim = bool(r.get("dimension")) if has_dimension else False
        rows.append(
            models.LiveFinancialRow(
                label=_safe_str(r.get("label", "")),
                dimension=dim,
                value=value,
            )
        )
        if len(rows) >= FINANCIAL_ROW_CAP:
            break

    return models.LiveFinancialStatement(
        statement=statement,  # type: ignore[arg-type]
        periodColumn=period_col,
        rows=int(df.shape[0]),
        cols=int(df.shape[1]),
        data=rows,
    )


def _get_line(df: Any, pattern: str, col: str) -> Optional[float]:
    """First non-null value whose label matches ``pattern`` and dimension==False."""
    label_series = df["label"].astype(str)
    mask = label_series.str.contains(pattern, case=False, na=False, regex=True)
    if "dimension" in df.columns:
        mask = mask & (df["dimension"] == False)  # noqa: E712 - explicit bool match
    rows = df[mask]
    for _, r in rows.iterrows():
        value = _to_float(r.get(col))
        if value is not None:
            return value
    return None


def line_item_margin(
    ticker: str, fiscal_year: int, form: Optional[str]
) -> models.LiveMargin:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    df = _statement_df(parsed, "income_statement")
    period_col = _pick_period_column(df, fiscal_year)
    if period_col is None:
        raise EdgarError("Could not determine a period column for the income statement.", 400)

    total_rev = _get_line(df, r"^Total revenues net of interest expense$", period_col)
    if total_rev is None:
        # Fall back to a generic total-revenue label for non-bank filers.
        total_rev = _get_line(df, r"^Total revenue", period_col)
        if total_rev is None:
            total_rev = _get_line(df, r"revenue", period_col)
    net_income = _get_line(df, r"^Net income$", period_col)
    if net_income is None:
        net_income = _get_line(df, r"net income", period_col)

    margin: Optional[float] = None
    if total_rev not in (None, 0) and net_income is not None:
        margin = net_income / total_rev

    return models.LiveMargin(
        periodColumn=period_col,
        totalRevenue=total_rev,
        netIncome=net_income,
        netProfitMargin=margin,
    )


def totals(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveTotals:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    fin = getattr(parsed, "financials", None)
    if fin is None:
        raise EdgarError("This filing exposes no financial statements.", 404)

    return models.LiveTotals(
        netIncome=_call_getter(fin, "get_net_income"),
        totalAssets=_call_getter(fin, "get_total_assets"),
        totalLiabilities=_call_getter(fin, "get_total_liabilities"),
        stockholdersEquity=_call_getter(fin, "get_stockholders_equity"),
        operatingCashFlow=_call_getter(fin, "get_operating_cash_flow"),
        # Surfaced deliberately: for banks (e.g. AXP) this returns the
        # 'Discount revenue' sub-line, not the headline total -> the gotcha.
        revenueGetter=_call_getter(fin, "get_revenue"),
    )


def xbrl_query(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    concept: Optional[str],
    label: Optional[str],
    exact: Optional[bool],
    dimension: Optional[str],
    period_end: Optional[str],
) -> models.LiveXbrlQuery:
    filing = _resolve(ticker, fiscal_year, form).filing
    try:
        xb = filing.xbrl()
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"This filing has no XBRL data: {exc}", 404) from exc
    if xb is None:
        raise EdgarError("This filing has no XBRL data.", 404)

    try:
        q = xb.query()
        if concept:
            q = q.by_concept(concept)
        if label:
            q = q.by_label(label, exact=bool(exact))
        if dimension:
            q = q.by_dimension(dimension)
        df = q.to_dataframe(
            "concept",
            "label",
            "value",
            "numeric_value",
            "period_end",
            "unit_ref",
            "is_dimensioned",
            "dimension_member_label",
        )
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"XBRL query failed: {exc}", 400) from exc

    if df is None or getattr(df, "empty", True):
        return models.LiveXbrlQuery(rows=[])

    cols = set(str(c) for c in df.columns)
    has_numeric = "numeric_value" in cols
    has_member = "dimension_member_label" in cols

    rows: List[models.LiveXbrlRow] = []
    for _, r in df.iterrows():
        pe = _safe_str(r.get("period_end", ""))
        if period_end and pe != period_end:
            continue
        value = None
        if has_numeric:
            value = _to_float(r.get("numeric_value"))
        if value is None:
            value = _to_float(r.get("value"))
        unit = r.get("unit_ref")
        member = r.get("dimension_member_label") if has_member else None
        rows.append(
            models.LiveXbrlRow(
                concept=_safe_str(r.get("concept", "")),
                label=_safe_str(r.get("label", "")),
                value=value,
                periodEnd=pe,
                unitRef=_safe_str(unit) if unit is not None and _safe_str(unit) else None,
                isDimensioned=bool(r.get("is_dimensioned", False)),
                dimensionMemberLabel=_safe_str(member) if member is not None and _safe_str(member) else None,
            )
        )
        if len(rows) >= XBRL_ROW_CAP:
            break

    return models.LiveXbrlQuery(rows=rows)


def chunk_stats(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveChunkStats:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    cd = getattr(parsed, "chunked_document", None)
    if cd is None:
        raise EdgarError("This filing has no chunked document.", 404)
    chunks = list(getattr(cd, "chunks", []) or [])
    table_chunks = sum(
        1 for ch in chunks if any("Table" in type(b).__name__ for b in ch)
    )
    try:
        avg = float(cd.average_chunk_size())
    except Exception:  # noqa: BLE001
        avg = 0.0
    return models.LiveChunkStats(
        chunks=len(chunks),
        avgChars=int(round(avg)),
        tableChunks=table_chunks,
    )


def table_markdown(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveTableMarkdown:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    cd = getattr(parsed, "chunked_document", None)
    if cd is None:
        raise EdgarError("This filing has no chunked document.", 404)
    try:
        table_blocks = list(cd.tables())
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"Could not enumerate table chunks: {exc}", 400) from exc

    fy = str(fiscal_year)
    chosen: Optional[str] = None
    first: Optional[str] = None
    for t in table_blocks:
        try:
            md = t.to_markdown()
        except Exception:  # noqa: BLE001
            continue
        if first is None:
            first = md
        if "$" in md and fy in md:
            chosen = md
            break
    md = chosen or first
    if not md:
        raise EdgarError("No renderable financial table chunk found in this filing.", 404)
    return models.LiveTableMarkdown(markdown=md)


# ---------------------------------------------------------------------------
# Table tools (progressive-disclosure ladder: list -> describe -> fetch)
# ---------------------------------------------------------------------------


def list_tables(
    ticker: str, fiscal_year: int, form: Optional[str]
) -> models.LiveTableCatalog:
    """Enumerate the tables in one filing (no cell values), for citation/triage."""
    entry = _resolve(ticker, fiscal_year, form)
    parsed = entry.parsed
    filing_meta = _meta_from_filing(entry.filing)
    descriptors: List[models.LiveTableDescriptor] = []

    # Statements first (stable ids, human anchors).
    fin = getattr(parsed, "financials", None)
    if fin is not None:
        for kind in _STATEMENT_KINDS:
            table_id = f"statement:{kind}"
            try:
                m = _materialize_table(parsed, table_id)
            except EdgarError:
                continue
            descriptors.append(_descriptor_from_materialized(table_id, m))

    # Block tables — delegate to the same materializer describe/fetch use, so a
    # descriptor is computed from the identical grid (no catalog/grid drift).
    cd = getattr(parsed, "chunked_document", None)
    if cd is not None:
        try:
            blocks = list(cd.tables())
        except Exception:  # noqa: BLE001 - a filing without block tables is fine
            blocks = []
        for i, blk in enumerate(blocks[:TABLE_CATALOG_CAP]):
            try:
                m = _materialize_from_markdown(blk.to_markdown(), f"Table {i + 1}")
            except Exception:  # noqa: BLE001 - skip unrenderable blocks
                continue
            descriptors.append(_descriptor_from_materialized(f"block:{i}", m))

    return models.LiveTableCatalog(
        filing=filing_meta,
        tableCount=len(descriptors),
        tables=descriptors,
    )


def describe_table(
    ticker: str,
    fiscal_year: int,
    form: Optional[str],
    table_id: str,
    sample_rows: Optional[int] = None,
) -> models.LiveTableSchema:
    """Columns + all row labels (the addressable vocabulary) + a few sample rows."""
    parsed = _resolve(ticker, fiscal_year, form).parsed
    m = _materialize_table(parsed, table_id)
    if sample_rows is None:
        n = SAMPLE_ROWS_DEFAULT
    else:
        n = max(0, min(int(sample_rows), SAMPLE_ROWS_CAP))
    return models.LiveTableSchema(
        tableId=table_id,
        title=m.title,
        source=m.source,
        section=m.section,
        unit=None,
        columns=_columns_models(m),
        periods=list(m.columns),
        # rowLabels is the returned (capped) vocabulary; rowCount is the true
        # size, so a shorter rowLabels than rowCount signals a row-cap truncation.
        rowLabels=[str(r["label"]) for r in m.rows],
        rowCount=m.full_row_count,
        colCount=m.full_col_count,
        sampleRows=_row_models(m, limit=n),
        markdown=m.markdown,
    )


def fetch_table(
    ticker: str, fiscal_year: int, form: Optional[str], table_id: str
) -> models.LiveTableGrid:
    """Fully addressable multi-period grid for one table."""
    parsed = _resolve(ticker, fiscal_year, form).parsed
    m = _materialize_table(parsed, table_id)
    truncated = (m.full_row_count > len(m.rows)) or (m.full_col_count > len(m.columns))
    return models.LiveTableGrid(
        tableId=table_id,
        title=m.title,
        source=m.source,
        section=m.section,
        unit=None,
        columns=_columns_models(m),
        periods=list(m.columns),
        rows=_row_models(m),
        rowCount=m.full_row_count,
        colCount=m.full_col_count,
        truncated=truncated,
    )


def context(ticker: str, fiscal_year: int, form: Optional[str]) -> models.LiveContext:
    parsed = _resolve(ticker, fiscal_year, form).parsed
    try:
        ctx = parsed.to_context(detail="standard")
    except TypeError:
        ctx = parsed.to_context()
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"Could not build the context summary: {exc}", 400) from exc
    return models.LiveContext(context=_safe_str(ctx or ""))


def search(query: str, forms: Optional[str], limit: Optional[int]) -> models.LiveSearch:
    lim = limit if limit and limit > 0 else 5
    try:
        res = search_filings(query, forms=forms or "10-K", limit=lim)
    except Exception as exc:  # noqa: BLE001
        raise EdgarError(f"EDGAR full-text search failed: {exc}", 400) from exc

    total = int(getattr(res, "total", 0) or 0)
    results = list(getattr(res, "results", []) or [])
    hits: List[models.LiveSearchHit] = []
    for h in results[:lim]:
        hits.append(
            models.LiveSearchHit(
                score=_to_float(getattr(h, "score", None)) or 0.0,
                form=_safe_str(getattr(h, "form", "")),
                company=_safe_str(getattr(h, "company", "")),
                filed=_safe_str(getattr(h, "filed", "")),
            )
        )
    return models.LiveSearch(total=total, hits=hits)


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------


def _safe_str(value: Any) -> str:
    if value is None:
        return ""
    return str(value)


def _to_float(value: Any) -> Optional[float]:
    if value is None:
        return None
    try:
        # pandas NaN check without importing pandas/numpy directly
        if value != value:  # NaN
            return None
    except Exception:  # noqa: BLE001
        pass
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _call_getter(fin: Any, name: str) -> Optional[float]:
    getter = getattr(fin, name, None)
    if getter is None:
        return None
    try:
        return _to_float(getter())
    except Exception:  # noqa: BLE001
        return None


# ---------------------------------------------------------------------------
# Table-tool helpers (materialize once, project into the three DTOs)
# ---------------------------------------------------------------------------


@dataclass
class _Materialized:
    """One table reduced to a faithful, addressable grid (the shared source)."""

    title: str
    source: str  # "statement" | "block"
    section: str
    markdown: Optional[str]
    columns: List[str]
    # rows: [{label: str, dimension: bool, cells: [(text: str, value: Optional[float])]}]
    rows: List[Dict[str, Any]]
    # True pre-cap sizes (columns/rows above may be capped) — drives `truncated`
    # and keeps rowCount/colCount honest about the table's real shape.
    full_row_count: int
    full_col_count: int


def _parse_cell_number(text: Any) -> Optional[float]:
    """Parse a rendered cell ('$52,862', '(1,200)', '12.4%') to a float."""
    s = str(text).strip()
    if s in ("", "-", "—", "–", "N/A", "n/a", "NA", "na", "None"):
        return None
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()").replace("$", "").replace(",", "").replace("%", "").strip()
    if not s:
        return None
    try:
        v = float(s)
    except ValueError:
        return None
    return -v if neg else v


def _fmt_cell(value: Optional[float]) -> str:
    """Render a statement value as a plain grouped number ('' for None)."""
    if value is None or not math.isfinite(value):
        return ""
    if value == int(value):
        return f"{value:,.0f}"
    return f"{value:,.4g}"


def _parse_markdown_table(md: str) -> Tuple[List[str], List[Tuple[str, List[str]]]]:
    """Split a markdown table into (column headers, [(row_label, data_cells)])."""
    lines = [ln for ln in md.splitlines() if "|" in ln]
    if not lines:
        return ([], [])

    def cells(ln: str) -> List[str]:
        parts = [p.strip() for p in ln.split("|")]
        # Drop one leading and one trailing empty cell produced by outer pipes.
        if parts and parts[0] == "":
            parts = parts[1:]
        if parts and parts[-1] == "":
            parts = parts[:-1]
        return parts

    def is_sep(parts: List[str]) -> bool:
        if not parts:
            return False
        has_dash = False
        for p in parts:
            if p == "":
                continue
            if not re.fullmatch(r":?-+:?", p):
                return False
            has_dash = True
        return has_dash

    header = cells(lines[0])
    body = lines[1:]
    if body:
        first_body = cells(body[0])
        # Skip a separator row ('| --- | --- |') only when it spans the header
        # width — a ragged all-dash line is more likely a real data row.
        if is_sep(first_body) and len(first_body) == len(header):
            body = body[1:]

    # First header cell labels the row-label column; the rest are data columns.
    # Always drop it (even a 1-cell header) so cell[0] is consistently the label.
    columns = header[1:]

    rows: List[Tuple[str, List[str]]] = []
    for ln in body:
        parts = cells(ln)
        if not parts:
            continue
        row_label = parts[0]
        data = parts[1:]
        if columns:
            data = (data + [""] * len(columns))[: len(columns)]
        rows.append((row_label, data))
    return (columns, rows)


def _period_columns(df: Any) -> List[Any]:
    """The real period columns of a financials DataFrame.

    ``to_dataframe()`` interleaves XBRL metadata columns (concept, level,
    abstract, dimension_*) with period columns like '2022-12-31 (FY)'. Keep only
    the period-looking ones so a statement grid's 'periods' are fiscal periods,
    not metadata. Falls back to "everything that isn't known metadata" if the
    positive match finds nothing (unusual column naming).
    """
    out = [
        c
        for c in df.columns
        if str(c) not in _NON_PERIOD_COLS
        and ("(FY)" in str(c) or re.match(r"^\d{4}", str(c)))
    ]
    if not out:
        out = [c for c in df.columns if str(c) not in _NON_PERIOD_COLS]
    return out


def _materialize_from_df(df: Any, title: str) -> _Materialized:
    """Materialize a financials DataFrame into a multi-period grid."""
    period_cols_all = _period_columns(df)
    period_cols = period_cols_all[:TABLE_COL_CAP]
    columns = [str(c) for c in period_cols]
    has_dim = "dimension" in df.columns
    rows: List[Dict[str, Any]] = []
    for _, r in df.iterrows():
        cells = [
            (_fmt_cell(_to_float(r.get(c))), _to_float(r.get(c)))
            for c in period_cols
        ]
        rows.append(
            {
                "label": _safe_str(r.get("label", "")),
                "dimension": bool(r.get("dimension")) if has_dim else False,
                "cells": cells,
            }
        )
        if len(rows) >= TABLE_ROW_CAP:
            break
    return _Materialized(
        title=title,
        source="statement",
        section="Financial Statements",
        markdown=None,
        columns=columns,
        rows=rows,
        full_row_count=int(df.shape[0]),
        full_col_count=len(period_cols_all),
    )


def _materialize_from_markdown(md: str, title: str) -> _Materialized:
    """Materialize a rendered markdown table block into a grid (faithful text)."""
    columns_all, mdrows = _parse_markdown_table(md)
    columns = columns_all[:TABLE_COL_CAP]
    rows: List[Dict[str, Any]] = []
    for (row_label, data) in mdrows[:TABLE_ROW_CAP]:
        data = data[: len(columns)]
        cells = [(t, _parse_cell_number(t)) for t in data]
        rows.append({"label": str(row_label), "dimension": False, "cells": cells})
    return _Materialized(
        title=title,
        source="block",
        section="",
        markdown=md,
        columns=columns,
        rows=rows,
        full_row_count=len(mdrows),
        full_col_count=len(columns_all),
    )


def _materialize_table(parsed: Any, table_id: str) -> _Materialized:
    """Resolve a tableId to a faithful grid; raise EdgarError on bad ids."""
    if table_id.startswith("statement:"):
        kind = table_id.split(":", 1)[1]
        if kind not in _STATEMENT_KINDS:
            raise EdgarError(f"Unknown tableId '{table_id}'.", 404)
        df = _statement_df(parsed, kind)  # raises EdgarError if absent
        return _materialize_from_df(df, _STATEMENT_TITLES[kind])

    if table_id.startswith("block:"):
        try:
            idx = int(table_id.split(":", 1)[1])
        except ValueError:
            raise EdgarError(f"Unknown tableId '{table_id}'.", 404)
        cd = getattr(parsed, "chunked_document", None)
        if cd is None:
            raise EdgarError("This filing has no chunked document.", 404)
        blocks = list(cd.tables())
        if idx < 0 or idx >= len(blocks):
            raise EdgarError(
                f"Table index {idx} out of range (0..{len(blocks) - 1}).", 404
            )
        return _materialize_from_markdown(
            blocks[idx].to_markdown(), f"Table {idx + 1}"
        )

    raise EdgarError(f"Unknown tableId '{table_id}'.", 404)


def _columns_models(m: _Materialized) -> List[models.LiveTableColumn]:
    return [
        models.LiveTableColumn(colId=f"c{j}", label=lbl)
        for j, lbl in enumerate(m.columns)
    ]


def _row_models(
    m: _Materialized, limit: Optional[int] = None
) -> List[models.LiveTableRow]:
    source_rows = m.rows[:limit] if limit is not None else m.rows
    out: List[models.LiveTableRow] = []
    for i, row in enumerate(source_rows):
        cells = [
            models.LiveTableCell(
                colId=f"c{j}",
                period=(m.columns[j] if j < len(m.columns) else ""),
                text=str(text)[:CELL_TEXT_CAP],
                value=val,
            )
            for j, (text, val) in enumerate(row["cells"])
        ]
        out.append(
            models.LiveTableRow(
                rowId=f"r{i}",
                label=str(row["label"])[:CELL_TEXT_CAP],
                dimension=row["dimension"],
                cells=cells,
            )
        )
    return out


def _numeric_density(m: _Materialized) -> float:
    total = sum(len(r["cells"]) for r in m.rows)
    nonnull = sum(1 for r in m.rows for (_, v) in r["cells"] if v is not None)
    return (nonnull / total) if total else 0.0


def _descriptor_from_materialized(
    table_id: str, m: _Materialized
) -> models.LiveTableDescriptor:
    return models.LiveTableDescriptor(
        tableId=table_id,
        title=m.title,
        source=m.source,
        section=m.section,
        periods=list(m.columns),
        rowCount=m.full_row_count,
        colCount=m.full_col_count,
        rowLabelsPreview=[str(r["label"]) for r in m.rows[:ROW_LABEL_PREVIEW]],
        numericDensity=round(_numeric_density(m), 4),
    )
