// Shared DTO types for the typed window.api IPC contract.
// Imported by BOTH the Electron main-process services and the renderer.
// Keep this file dependency-free (pure types) so it compiles under
// tsconfig.web.json and tsconfig.node.json alike.

// ---------------------------------------------------------------------------
// FinanceBench (upstream patronus-ai open-source dataset, fetched + cached by main)
// ---------------------------------------------------------------------------

/** One evidence object attached to a FinanceBench record (1-3 per record). */
export interface FinanceBenchEvidence {
  evidence_text: string
  doc_name: string
  evidence_page_num: number
  evidence_text_full_page: string
}

export type FinanceBenchQuestionType = 'metrics-generated' | 'domain-relevant' | 'novel-generated'

/**
 * A single upstream FinanceBench open-source record.
 *
 * Fields up to `evidence` come verbatim from
 * data/financebench_open_source.jsonl. The trailing fields
 * (gics_sector, doc_type, doc_period, doc_link) are NOT in the open-source
 * file -- main joins them on `doc_name` from
 * data/financebench_document_information.jsonl. They are optional/nullable
 * because the join may miss.
 */
export interface FinanceBenchRecord {
  financebench_id: string
  company: string
  doc_name: string
  question_type: string
  question_reasoning: string | null
  domain_question_num: string | null
  question: string
  answer: string
  justification: string | null
  dataset_subset_label: string
  evidence: FinanceBenchEvidence[]
  // joined from the companion document-information file (nullable on miss)
  gics_sector: string | null
  doc_type: string | null
  doc_period: number | null
  doc_link: string | null
}

/** Provenance for the cached FinanceBench dataset. */
export interface FinanceBenchSource {
  url: string
  cachedAt: string | null
  count: number
}

/**
 * Curated detail mirrored from the engine's EvalRecord (financebench_starter.jsonl).
 * Surfaced for badging + the detail overlay. All fields nullable.
 * Keyed by `questionId` === upstream financebench_id.
 */
export type FailureMode = 'segment' | 'multi_company' | 'routing' | 'calc_chain'

export interface CuratedDetail {
  questionId: string
  goldAnswer: string | null
  goldEvidence: string | null
  failureMode: FailureMode | null
  ticker: string | null
  fiscalYear: number | null
  docName: string | null
  questionType: string | null
}

// ---------------------------------------------------------------------------
// EDGAR (live against data.sec.gov / www.sec.gov via the main-process client)
// ---------------------------------------------------------------------------

/** A company match from the company_tickers.json master file. */
export interface CompanyMatch {
  cik: string
  ticker: string
  name: string
}

/** A single filing row derived from a company's submissions history. */
export interface FilingRow {
  form: string
  filingDate: string
  reportDate: string
  accessionNumber: string
  accessionNoDashes: string
  primaryDocument: string
  primaryDocDescription: string
  indexUrl: string
  primaryDocUrl: string
}

/** A single document inside a filing's archive folder. */
export interface FilingDocument {
  name: string
  type: string
  description: string
  url: string
}

// ---------------------------------------------------------------------------
// Python sidecar (FastAPI wrapping edgartools) — live EDGAR Tools capabilities.
// The renderer never talks to the sidecar directly: it goes renderer -> IPC ->
// main -> loopback HTTP (token-guarded), mirroring the edgar.ts proxy pattern.
// Every edgarLive method maps 1:1 to a sidecar route `POST /edgar/<method>`
// whose JSON body is the args object and whose JSON response is the DTO below.
// ---------------------------------------------------------------------------

/** Lifecycle state of the local Python sidecar process. */
export type SidecarState = 'stopped' | 'starting' | 'ready' | 'error'

/**
 * Sidecar status surfaced to the renderer. Carries no secrets — `edgarIdentity`
 * is the public "Name <email>" string the SEC asks clients to send.
 */
export interface SidecarStatus {
  state: SidecarState
  port: number | null
  pythonPath: string | null
  edgartoolsVersion: string | null
  edgarIdentity: string | null
  /** Last error message when state === 'error' (e.g. python missing, import failed). */
  error: string | null
}

/** Identifies the target filing for a live edgartools call. `form` defaults to '10-K'. */
export interface FilingRef {
  ticker: string
  fiscalYear: number
  form?: string
}

/** Full metadata for one resolved filing (the citation fields a grounded answer needs). */
export interface LiveFilingMeta {
  company: string
  cik: string
  accessionNo: string
  form: string
  filingDate: string
  periodOfReport: string
  primaryDocument: string
  url: string
}

/** One candidate filing returned by listFilings (before picking by period_of_report). */
export interface LiveFilingCandidate {
  form: string
  accessionNo: string
  filingDate: string
  periodOfReport: string
}

export type RenderFormat = 'text' | 'markdown' | 'html'

/** Lengths of the three raw renderings + the first markdown headings. */
export interface LiveRenderSummary {
  textLen: number
  markdownLen: number
  htmlLen: number
  markdownHeadings: string[]
}

/** Character counts for the big narrative sections + a Business preview. */
export interface LiveSections {
  businessChars: number
  riskFactorsChars: number
  mdnaChars: number
  businessPreview: string
}

/** The sorted-unique Item labels present in the filing. */
export interface LiveItems {
  items: string[]
}

/** One Item's text addressed by label (preview is capped). */
export interface LiveItem {
  label: string
  length: number
  preview: string
}

/** The inferred Parts -> Items outline, rendered to plain text. */
export interface LiveStructure {
  text: string
}

export interface LiveGrepMatch {
  snippet: string
}

/** Keyword search within the one filing's prose. `matches` is capped. */
export interface LiveGrep {
  query: string
  matchCount: number
  matches: LiveGrepMatch[]
}

/** One row of a financial-statement DataFrame, projected to the requested period column. */
export interface LiveFinancialRow {
  label: string
  dimension: boolean
  value: number | null
}

export type StatementKind = 'income_statement' | 'balance_sheet' | 'cash_flow'

/** A financial statement projected to label + dimension + one period column. */
export interface LiveFinancialStatement {
  statement: StatementKind
  periodColumn: string
  rows: number
  cols: number
  data: LiveFinancialRow[]
}

/** The derived net-profit-margin example (two grounded cells -> a ratio). */
export interface LiveMargin {
  periodColumn: string
  totalRevenue: number | null
  netIncome: number | null
  netProfitMargin: number | null
}

/** Convenience-getter totals. `revenueGetter` exposes the bank get_revenue() gotcha. */
export interface LiveTotals {
  netIncome: number | null
  totalAssets: number | null
  totalLiabilities: number | null
  stockholdersEquity: number | null
  operatingCashFlow: number | null
  revenueGetter: number | null
}

/** One XBRL fact row (concept, period, value, unit, dimension membership). */
export interface LiveXbrlRow {
  concept: string
  label: string
  value: number | null
  periodEnd: string
  unitRef: string | null
  isDimensioned: boolean
  dimensionMemberLabel: string | null
}

export interface LiveXbrlQuery {
  rows: LiveXbrlRow[]
}

/** Table-aware chunker stats. */
export interface LiveChunkStats {
  chunks: number
  avgChars: number
  tableChunks: number
}

/** A single financial table rendered to markdown (numbers intact). */
export interface LiveTableMarkdown {
  markdown: string
}

/** The ~900-char LLM-ready summary header (to_context). */
export interface LiveContext {
  context: string
}

export interface LiveSearchHit {
  score: number
  form: string
  company: string
  filed: string
}

/** Live full-text search across all of EDGAR (search_filings). */
export interface LiveSearch {
  total: number
  hits: LiveSearchHit[]
}

// ---------------------------------------------------------------------------
// window.api surface (the typed preload contextBridge contract)
// ---------------------------------------------------------------------------

export interface AppApi {
  getKeyStatus(): Promise<Record<string, boolean>>
  getEdgarIdentity(): Promise<string>
  getEngineDir(): Promise<string>
  setEngineDir(dir: string): Promise<void>
  getPythonPath(): Promise<string>
  setPythonPath(path: string): Promise<void>
  setSecret(key: string, value: string): Promise<void>
  importEnv(path?: string): Promise<{ imported: string[] }>
}

/** Lifecycle control for the local Python sidecar. */
export interface SidecarApi {
  status(): Promise<SidecarStatus>
  start(): Promise<SidecarStatus>
  stop(): Promise<SidecarStatus>
}

/**
 * Live edgartools capabilities, proxied through main to the sidecar. Each method
 * maps to `POST /edgar/<method>` on the sidecar; the args object is the JSON body.
 * Methods reject with a descriptive Error when the sidecar is not ready.
 */
export interface EdgarLiveApi {
  listFilings(ref: FilingRef & { years?: number[] }): Promise<LiveFilingCandidate[]>
  resolveFiling(ref: FilingRef): Promise<LiveFilingMeta>
  metadata(ref: FilingRef): Promise<LiveFilingMeta>
  renderSummary(ref: FilingRef): Promise<LiveRenderSummary>
  sections(ref: FilingRef): Promise<LiveSections>
  items(ref: FilingRef): Promise<LiveItems>
  item(ref: FilingRef & { label: string }): Promise<LiveItem>
  structure(ref: FilingRef): Promise<LiveStructure>
  grep(ref: FilingRef & { query: string }): Promise<LiveGrep>
  financials(ref: FilingRef & { statement: StatementKind }): Promise<LiveFinancialStatement>
  lineItemMargin(ref: FilingRef): Promise<LiveMargin>
  totals(ref: FilingRef): Promise<LiveTotals>
  xbrlQuery(
    ref: FilingRef & {
      concept?: string
      label?: string
      exact?: boolean
      dimension?: string
      periodEnd?: string
    }
  ): Promise<LiveXbrlQuery>
  chunkStats(ref: FilingRef): Promise<LiveChunkStats>
  tableMarkdown(ref: FilingRef): Promise<LiveTableMarkdown>
  context(ref: FilingRef): Promise<LiveContext>
  search(opts: { query: string; forms?: string; limit?: number }): Promise<LiveSearch>
}

export interface FinanceBenchApi {
  list(opts?: { refresh?: boolean }): Promise<FinanceBenchRecord[]>
  curatedIds(): Promise<string[]>
  curatedDetail(id: string): Promise<CuratedDetail | null>
  source(): Promise<FinanceBenchSource>
}

export interface EdgarApi {
  searchCompanies(query: string): Promise<CompanyMatch[]>
  listFilings(opts: { cik: string; forms?: string[]; limit?: number }): Promise<FilingRow[]>
  getFilingDocuments(opts: { cik: string; accession: string }): Promise<FilingDocument[]>
}

export interface Api {
  app: AppApi
  financebench: FinanceBenchApi
  edgar: EdgarApi
  sidecar: SidecarApi
  edgarLive: EdgarLiveApi
}

/** Canonical IPC channel names (single source of truth for main + preload). */
export const IpcChannels = {
  app: {
    getKeyStatus: 'app:keyStatus',
    getEdgarIdentity: 'app:edgarIdentity',
    getEngineDir: 'app:getEngineDir',
    setEngineDir: 'app:setEngineDir',
    getPythonPath: 'app:getPythonPath',
    setPythonPath: 'app:setPythonPath',
    setSecret: 'app:setSecret',
    importEnv: 'app:importEnv'
  },
  financebench: {
    list: 'fb:list',
    curatedIds: 'fb:curatedIds',
    curatedDetail: 'fb:curatedDetail',
    source: 'fb:source'
  },
  edgar: {
    search: 'edgar:search',
    listFilings: 'edgar:listFilings',
    filingDocs: 'edgar:filingDocs'
  },
  sidecar: {
    status: 'sidecar:status',
    start: 'sidecar:start',
    stop: 'sidecar:stop'
  },
  edgarLive: {
    listFilings: 'edgarLive:listFilings',
    resolveFiling: 'edgarLive:resolveFiling',
    metadata: 'edgarLive:metadata',
    renderSummary: 'edgarLive:renderSummary',
    sections: 'edgarLive:sections',
    items: 'edgarLive:items',
    item: 'edgarLive:item',
    structure: 'edgarLive:structure',
    grep: 'edgarLive:grep',
    financials: 'edgarLive:financials',
    lineItemMargin: 'edgarLive:lineItemMargin',
    totals: 'edgarLive:totals',
    xbrlQuery: 'edgarLive:xbrlQuery',
    chunkStats: 'edgarLive:chunkStats',
    tableMarkdown: 'edgarLive:tableMarkdown',
    context: 'edgarLive:context',
    search: 'edgarLive:search'
  }
} as const

/** The secret keys the app knows about (drives Settings + key-status badges). */
export const SECRET_KEYS = [
  'EDGAR_IDENTITY',
  'ANTHROPIC_API_KEY',
  'VOYAGE_API_KEY',
  'OPENAI_API_KEY',
  'FMP_API_KEY',
  'LANGFUSE_PUBLIC_KEY',
  'LANGFUSE_SECRET_KEY',
  'LANGFUSE_BASE_URL'
] as const

export type SecretKey = (typeof SECRET_KEYS)[number]
