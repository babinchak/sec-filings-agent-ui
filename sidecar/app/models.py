"""Pydantic v2 request/response models.

Response field names match the TypeScript DTOs in
``src/shared/ipc.ts`` EXACTLY (camelCase). The Electron renderer consumes these
JSON shapes verbatim, so do not rename a field without updating the contract.
"""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel

RenderFormat = Literal["text", "markdown", "html"]
StatementKind = Literal["income_statement", "balance_sheet", "cash_flow"]
TableSource = Literal["statement", "block"]


# ---------------------------------------------------------------------------
# Request bodies (the args objects from EdgarLiveApi)
# ---------------------------------------------------------------------------


class FilingRef(BaseModel):
    ticker: str
    fiscalYear: int
    form: Optional[str] = None


class ListFilingsRequest(FilingRef):
    years: Optional[List[int]] = None


class ItemRequest(FilingRef):
    label: str


class GrepRequest(FilingRef):
    query: str


class FinancialsRequest(FilingRef):
    statement: StatementKind


class XbrlQueryRequest(FilingRef):
    concept: Optional[str] = None
    label: Optional[str] = None
    exact: Optional[bool] = None
    dimension: Optional[str] = None
    periodEnd: Optional[str] = None


class SearchRequest(BaseModel):
    query: str
    forms: Optional[str] = None
    limit: Optional[int] = None


class DescribeTableRequest(FilingRef):
    tableId: str
    sampleRows: Optional[int] = None


class FetchTableRequest(FilingRef):
    tableId: str


# ---------------------------------------------------------------------------
# Response models (mirror src/shared/ipc.ts DTOs)
# ---------------------------------------------------------------------------


class LiveFilingCandidate(BaseModel):
    form: str
    accessionNo: str
    filingDate: str
    periodOfReport: str


class LiveFilingMeta(BaseModel):
    company: str
    cik: str
    accessionNo: str
    form: str
    filingDate: str
    periodOfReport: str
    primaryDocument: str
    url: str


class LiveRenderSummary(BaseModel):
    textLen: int
    markdownLen: int
    htmlLen: int
    markdownHeadings: List[str]


class LiveSections(BaseModel):
    businessChars: int
    riskFactorsChars: int
    mdnaChars: int
    businessPreview: str


class LiveItems(BaseModel):
    items: List[str]


class LiveItem(BaseModel):
    label: str
    length: int
    preview: str


class LiveStructure(BaseModel):
    text: str


class LiveGrepMatch(BaseModel):
    snippet: str


class LiveGrep(BaseModel):
    query: str
    matchCount: int
    matches: List[LiveGrepMatch]


class LiveFinancialRow(BaseModel):
    label: str
    dimension: bool
    value: Optional[float] = None


class LiveFinancialStatement(BaseModel):
    statement: StatementKind
    periodColumn: str
    rows: int
    cols: int
    data: List[LiveFinancialRow]


class LiveMargin(BaseModel):
    periodColumn: str
    totalRevenue: Optional[float] = None
    netIncome: Optional[float] = None
    netProfitMargin: Optional[float] = None


class LiveTotals(BaseModel):
    netIncome: Optional[float] = None
    totalAssets: Optional[float] = None
    totalLiabilities: Optional[float] = None
    stockholdersEquity: Optional[float] = None
    operatingCashFlow: Optional[float] = None
    revenueGetter: Optional[float] = None


class LiveXbrlRow(BaseModel):
    concept: str
    label: str
    value: Optional[float] = None
    periodEnd: str
    unitRef: Optional[str] = None
    isDimensioned: bool
    dimensionMemberLabel: Optional[str] = None


class LiveXbrlQuery(BaseModel):
    rows: List[LiveXbrlRow]


class LiveChunkStats(BaseModel):
    chunks: int
    avgChars: int
    tableChunks: int


class LiveTableMarkdown(BaseModel):
    markdown: str


class LiveTableCell(BaseModel):
    colId: str
    period: str
    text: str
    value: Optional[float] = None


class LiveTableColumn(BaseModel):
    colId: str
    label: str


class LiveTableRow(BaseModel):
    rowId: str
    label: str
    dimension: bool
    cells: List[LiveTableCell]


class LiveTableDescriptor(BaseModel):
    tableId: str
    title: str
    source: TableSource
    section: str
    periods: List[str]
    rowCount: int
    colCount: int
    rowLabelsPreview: List[str]
    numericDensity: float


class LiveTableCatalog(BaseModel):
    filing: LiveFilingMeta
    tableCount: int
    tables: List[LiveTableDescriptor]


class LiveTableSchema(BaseModel):
    tableId: str
    title: str
    source: TableSource
    section: str
    unit: Optional[str] = None
    columns: List[LiveTableColumn]
    periods: List[str]
    rowLabels: List[str]
    rowCount: int
    colCount: int
    sampleRows: List[LiveTableRow]
    markdown: Optional[str] = None


class LiveTableGrid(BaseModel):
    tableId: str
    title: str
    source: TableSource
    section: str
    unit: Optional[str] = None
    columns: List[LiveTableColumn]
    periods: List[str]
    rows: List[LiveTableRow]
    rowCount: int
    colCount: int
    truncated: bool


class LiveContext(BaseModel):
    context: str


class LiveSearchHit(BaseModel):
    score: float
    form: str
    company: str
    filed: str


class LiveSearch(BaseModel):
    total: int
    hits: List[LiveSearchHit]


class Health(BaseModel):
    status: str
    edgartoolsVersion: str
    edgarIdentity: str
