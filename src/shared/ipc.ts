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

// ---------------------------------------------------------------------------
// Progressive-disclosure table ladder: list_tables (catalog, no cells) ->
// describe_table (columns + all row labels + sample rows) -> fetch_table
// (fully addressable multi-period grid). tableId is stable: statements use
// 'statement:<kind>'; block tables use 'block:<i>' (0-based chunked index).
// ---------------------------------------------------------------------------

/** Where a table came from: a parsed financial statement or a chunked block table. */
export type TableSource = 'statement' | 'block'

/** One addressable cell. `text` is as-rendered; `value` is the as-printed number or null. */
export interface LiveTableCell {
  colId: string
  period: string
  text: string
  value: number | null
}

/** One period column. `colId` is 'c0','c1',...; `label` is the header. */
export interface LiveTableColumn {
  colId: string
  label: string
}

/** One row. `rowId` is 'r0','r1',...; `dimension` flags statement dimension rows (block tables: false). */
export interface LiveTableRow {
  rowId: string
  label: string
  dimension: boolean
  cells: LiveTableCell[]
}

/** One catalog entry — table shape and a label preview, but NO cell values. */
export interface LiveTableDescriptor {
  tableId: string
  title: string
  source: TableSource
  section: string
  periods: string[]
  rowCount: number
  colCount: number
  rowLabelsPreview: string[]
  numericDensity: number
}

/** list_tables result: every table in one filing, shape-only. `filing` is the citation anchor. */
export interface LiveTableCatalog {
  filing: LiveFilingMeta
  tableCount: number
  tables: LiveTableDescriptor[]
}

/** describe_table result: columns + ALL row labels (the addressable vocabulary) + sample rows. */
export interface LiveTableSchema {
  tableId: string
  title: string
  source: TableSource
  section: string
  unit: string | null
  columns: LiveTableColumn[]
  periods: string[]
  rowLabels: string[]
  rowCount: number
  colCount: number
  sampleRows: LiveTableRow[]
  markdown: string | null
}

/** fetch_table result: the fully materialized, addressable multi-period grid. */
export interface LiveTableGrid {
  tableId: string
  title: string
  source: TableSource
  section: string
  unit: string | null
  columns: LiveTableColumn[]
  periods: string[]
  rows: LiveTableRow[]
  rowCount: number
  colCount: number
  truncated: boolean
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
// Compute (deterministic expression evaluator — the agent's eventual "table
// math" tool, built UI-side now and human-first). Every calculation is an
// inspectable node: named inputs -> formula -> result, with a post-order
// evaluation trace. Pure Python in the sidecar; no network, no secrets.
// compute.<method> maps 1:1 to POST /compute/<method>.
// ---------------------------------------------------------------------------

/** A named numeric input to an expression (e.g. {name:'revenue', value:383285000000}). */
export interface ComputeBinding {
  name: string
  value: number
}

/** One node of the evaluation trace: a sub-expression and the value it produced. */
export interface ComputeStep {
  expression: string
  value: number
}

/** The result of evaluating one expression over named bindings. */
export interface ComputeResult {
  expression: string
  bindings: ComputeBinding[]
  result: number | null
  /** Human-friendly rendering of `result` (percent / thousands-grouped / plain). */
  formatted: string
  /** Post-order evaluation trace — each sub-expression and its value, in order. */
  steps: ComputeStep[]
  error: string | null
}

/** One built-in function the evaluator understands (drives the operation palette). */
export interface ComputeFunctionDoc {
  name: string
  signature: string
  description: string
}

// ---------------------------------------------------------------------------
// Retrieval (our OWN hybrid retrieval stack — the engine is reference only,
// never imported). The sidecar ingests + chunks a 10-K (reusing edgartools'
// table-aware chunked_document), embeds chunks with Voyage, persists a local
// index (numpy dense matrix + bm25s), and fuses with weighted RRF. Unlike the
// engine it surfaces RAW per-ranker scores, a table-aware chunk flag, and
// tunable fusion knobs, so every retrieval layer is inspectable + ablatable.
// retrieval.<method> maps 1:1 to POST /retrieval/<method>. Needs VOYAGE_API_KEY.
// ---------------------------------------------------------------------------

/** How the raw query is transformed before retrieval. */
export type RetrievalQueryMode = 'raw' | 'rewrite' | 'hyde'

/**
 * The query-transform artifact — what an LLM produced from the raw query and
 * which text each ranker actually used. Surfaced so the rewrite / HyDE step is
 * inspectable, not a black box. For mode 'raw' the LLM fields are null and
 * denseQuery === lexicalQuery === original.
 */
export interface RetrievalTransform {
  mode: RetrievalQueryMode
  original: string
  /** The rewritten query (mode 'rewrite') else null. */
  rewritten: string | null
  /** The hypothetical answer document (mode 'hyde') else null. */
  hydeDoc: string | null
  /** Text actually embedded for DENSE retrieval (the HyDE doc when mode 'hyde'). */
  denseQuery: string
  /** Text used for bm25 LEXICAL retrieval (never the HyDE doc). */
  lexicalQuery: string
  /** The Anthropic model used for the transform, or null when mode 'raw'. */
  model: string | null
}

/** One retrieval unit (chunker output), with the table-aware flag the engine lacks. */
export interface RetrievalChunk {
  chunkId: string
  item: string
  sectionPath: string[]
  text: string
  tokenCount: number
  charStart: number
  charEnd: number
  containsTable: boolean
}

/** Metadata about a persisted per-filing index. */
export interface RetrievalIndexInfo {
  ticker: string
  fiscalYear: number
  form: string
  accessionNo: string | null
  company: string | null
  chunkCount: number
  tableChunkCount: number
  embedModel: string
  embedDim: number
  /** ISO timestamp the index was built, or null if not yet built. */
  builtAt: string | null
  sizeBytes: number | null
}

/** Outcome of a build (or a no-op when the index already existed and rebuild=false). */
export interface RetrievalBuildResult {
  index: RetrievalIndexInfo
  rebuilt: boolean
  ingestMs: number
  chunkMs: number
  embedMs: number
}

/** Compact view of a query embedding for the inspection UI. */
export interface RetrievalQueryEmbedding {
  dim: number
  norm: number
  /** First few dimensions, for a sparkline / sanity check. */
  preview: number[]
}

/**
 * One fused hit, carrying BOTH per-ranker ranks AND raw scores. The engine's
 * inspection layer can only expose the ranks; surfacing the raw cosine
 * similarity and BM25 score is the whole point of owning this ourselves.
 */
export interface RetrievalHit {
  /** Final 1-based display rank (== fusedRank when not reranked). */
  rank: number
  fusedScore: number
  /** 1-based rank by fused RRF score, BEFORE reranking — so the reshuffle is visible. */
  fusedRank: number
  denseRank: number | null
  denseScore: number | null
  lexicalRank: number | null
  lexicalScore: number | null
  /** Voyage rerank relevance score, or null when reranking is off. */
  rerankScore: number | null
  chunk: RetrievalChunk
}

/** A hybrid-search result with full pre-fusion provenance + the knobs used. */
export interface RetrievalSearchResult {
  query: string
  topK: number
  candidateK: number
  rrfK: number
  denseWeight: number
  lexicalWeight: number
  denseCandidates: number
  lexicalCandidates: number
  queryEmbedding: RetrievalQueryEmbedding
  /** The query-transform stage (mode 'raw' when no rewrite/HyDE was applied). */
  transform: RetrievalTransform
  /** Whether a Voyage rerank pass reordered the candidates. */
  reranked: boolean
  /** The rerank model used, or null when reranking was off. */
  rerankModel: string | null
  hits: RetrievalHit[]
}

/** Environment + index-inventory snapshot for the Retrieval Lab page. */
export interface RetrievalEnvStatus {
  voyageKeySet: boolean
  /** Whether ANTHROPIC_API_KEY is set — gates query rewrite + HyDE. */
  anthropicKeySet: boolean
  embedModel: string
  embedDim: number
  /** Default Voyage rerank model (e.g. 'rerank-2.5'). */
  rerankModel: string
  /** Default Anthropic model used for rewrite/HyDE (e.g. 'claude-haiku-4-5'). */
  transformModel: string
  indexDir: string
  indexes: RetrievalIndexInfo[]
}

// ---------------------------------------------------------------------------
// Retrieval judge (an LLM-as-judge inspection overlay for the Retrieval Lab).
// After a search, an Anthropic model reads the QUERY + the returned chunk TEXT
// (the retrieval scores are deliberately withheld so the verdict isn't circular)
// and grades how well each hit lines up with the query, whether the set is
// collectively answerable, and — when a transform ran — how good the rewrite /
// HyDE was. It measures APPARENT RELEVANCE + ANSWERABILITY, not factual
// correctness: with no gold answer, a plausibly-relevant-but-wrong-period chunk
// can still grade 'relevant'. Treat it as an intuition aid, not ground truth.
// retrieval.judge maps 1:1 to POST /retrieval/judge. Needs ANTHROPIC_API_KEY.
// ---------------------------------------------------------------------------

/** Per-hit relevance verdict the judge assigns. */
export type JudgeGrade = 'relevant' | 'partial' | 'off_topic'

/** Whether the returned chunks collectively look sufficient to answer the query. */
export type JudgeAnswerability = 'yes' | 'partial' | 'no'

/** Qualitative rating for a query transform (rewrite / HyDE). */
export type JudgeTransformQuality = 'good' | 'fair' | 'poor'

/** The judge's verdict on one returned hit, aligned by rank + chunkId. */
export interface RetrievalHitJudgment {
  /** Matches the judged hit's final rank, for lining up with the results table. */
  rank: number
  chunkId: string
  grade: JudgeGrade
  /** One-line justification for the grade. */
  reason: string
}

/**
 * The judge's read on the query transform — only present when a transform ran
 * (mode 'rewrite' | 'hyde'). For HyDE: was the hypothetical document well-formed,
 * in the right 10-K register/shape, and free of fabricated specifics that could
 * mislead dense retrieval? For rewrite: was intent preserved and retrievability
 * improved?
 */
export interface RetrievalTransformJudgment {
  mode: 'rewrite' | 'hyde'
  quality: JudgeTransformQuality
  comment: string
}

/** An LLM judge's assessment of a retrieval result (an inspection overlay). */
export interface RetrievalJudgment {
  query: string
  /** The Anthropic model that produced the judgment. */
  model: string
  /** Overall: do the returned chunks collectively look sufficient to answer? */
  answerable: JudgeAnswerability
  /** Prose overall assessment of how well the results line up with the query. */
  summary: string
  /** What's missing to fully answer, or '' when nothing notable is missing. */
  missing: string
  /** Per-hit relevance grades, aligned to the judged hits by rank/chunkId. */
  hits: RetrievalHitJudgment[]
  /** The transform assessment, or null when the search ran raw. */
  transform: RetrievalTransformJudgment | null
  /** The full verdict rendered as Markdown (for copying into a reader / LLM). */
  markdown: string
  /** Fixed honesty note: a model opinion over apparent relevance, not correctness. */
  caveat: string
}

/** One hit handed to the judge — chunk text + locating metadata, NO scores. */
export interface RetrievalJudgeHit {
  rank: number
  chunkId: string
  sectionPath: string[]
  containsTable: boolean
  text: string
}

/** The request the renderer assembles from a RetrievalSearchResult to judge it. */
export interface RetrievalJudgeRequest {
  query: string
  mode: RetrievalQueryMode
  rewritten?: string | null
  hydeDoc?: string | null
  hits: RetrievalJudgeHit[]
  /** Anthropic model override (default 'claude-sonnet-4-6'). */
  model?: string
}

// ---------------------------------------------------------------------------
// Agent (the e2e finance agent loop). An Anthropic tool-use loop running INSIDE
// the sidecar that orchestrates the curated agent tools — resolve a filing, walk
// the progressive table ladder, query XBRL, search the prose, and do
// deterministic math — to answer a finance question with a fully inspectable
// reasoning trace. The loop calls the sidecar's OWN service functions in-process
// (no HTTP hop), mirroring how the retrieval judge calls Anthropic directly.
// Needs ANTHROPIC_API_KEY; the search tool additionally needs VOYAGE_API_KEY.
// agent.<method> maps 1:1 to POST /agent/<method>.
// ---------------------------------------------------------------------------

/** The curated tool surface the agent can call (one Anthropic tool def each). */
export type AgentToolName =
  | 'resolve_filing'
  | 'list_tables'
  | 'describe_table'
  | 'fetch_table'
  | 'financials'
  | 'xbrl_query'
  | 'search_filing'
  | 'compute'

/** Why the loop stopped: a final answer, the round cap, or a hard error. */
export type AgentStopReason = 'answered' | 'max_steps' | 'error'

/** Anthropic token usage summed across every turn of one run. */
export interface AgentUsage {
  inputTokens: number
  outputTokens: number
}

/** One assistant text block (the agent's reasoning between/before tool calls). */
export interface AgentMessageStep {
  kind: 'message'
  text: string
}

/** One tool invocation the agent requested, paired with its outcome. */
export interface AgentToolStep {
  kind: 'tool'
  /** The Anthropic tool_use id, linking this call to its result. */
  callId: string
  tool: AgentToolName
  /** The arguments the model passed to the tool. */
  args: Record<string, unknown>
  ok: boolean
  durationMs: number
  /** One-line human summary of the outcome (always present). */
  summary: string
  /** The structured result the tool returned (the same JSON the model saw); null on error. */
  result: unknown
  /** Error message when `ok` is false, else null. */
  error: string | null
}

/** One step of the agent's reasoning trace. */
export type AgentStep = AgentMessageStep | AgentToolStep

/** The full transcript of one agent run over a finance question. */
export interface AgentRunResult {
  question: string
  /** The Anthropic model that drove the loop. */
  model: string
  /** The final grounded answer in Markdown (empty unless stopReason === 'answered'). */
  answer: string
  /** Ordered trace: interleaved assistant messages and tool calls. */
  steps: AgentStep[]
  /** Distinct filings the agent resolved/touched — the citation anchors. */
  filings: LiveFilingMeta[]
  stopReason: AgentStopReason
  /** Tool-use rounds the loop actually ran. */
  rounds: number
  maxRounds: number
  usage: AgentUsage
  elapsedMs: number
  /** Set when stopReason === 'error', else null. */
  error: string | null
}

/** Catalog entry describing one agent tool (drives the capability panel). */
export interface AgentToolInfo {
  name: AgentToolName
  summary: string
  /** Whether this tool needs a built retrieval index (and so VOYAGE_API_KEY). */
  needsRetrieval: boolean
}

/** Environment snapshot for the Agent page — gates the run on the Anthropic key. */
export interface AgentEnvStatus {
  /** Gates the whole loop. */
  anthropicKeySet: boolean
  /** Gates the `search_filing` (hybrid retrieval) tool only. */
  voyageKeySet: boolean
  /** Default Anthropic model the loop uses. */
  model: string
  /** Default max tool-use rounds. */
  maxRounds: number
  tools: AgentToolInfo[]
}

/** Ask the agent a finance question; the optional filing hint biases the target. */
export interface AgentAskRequest {
  question: string
  /** Optional filing hint to bias the agent toward a specific company. */
  ticker?: string
  fiscalYear?: number
  form?: string
  /** Override the loop's max tool-use rounds (default from status). */
  maxRounds?: number
  /** Anthropic model override. */
  model?: string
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
  listTables(ref: FilingRef): Promise<LiveTableCatalog>
  describeTable(ref: FilingRef & { tableId: string; sampleRows?: number }): Promise<LiveTableSchema>
  fetchTable(ref: FilingRef & { tableId: string }): Promise<LiveTableGrid>
  context(ref: FilingRef): Promise<LiveContext>
  search(opts: { query: string; forms?: string; limit?: number }): Promise<LiveSearch>
}

/** The deterministic expression evaluator (table math), proxied to the sidecar. */
export interface ComputeApi {
  evaluate(input: { expression: string; bindings?: Record<string, number> }): Promise<ComputeResult>
  functions(): Promise<ComputeFunctionDoc[]>
}

/**
 * Our own hybrid retrieval stack, proxied to the sidecar. Building an index
 * needs VOYAGE_API_KEY (threaded into the sidecar env by main). Methods reject
 * with a descriptive Error when the sidecar is not ready or the key is missing.
 */
export interface RetrievalApi {
  status(): Promise<RetrievalEnvStatus>
  listIndexes(): Promise<RetrievalIndexInfo[]>
  buildIndex(ref: FilingRef & { rebuild?: boolean }): Promise<RetrievalBuildResult>
  deleteIndex(ref: FilingRef): Promise<{ deleted: boolean }>
  search(
    req: FilingRef & {
      query: string
      topK?: number
      candidateK?: number
      rrfK?: number
      denseWeight?: number
      lexicalWeight?: number
      /** Transform the query before retrieval ('raw' | 'rewrite' | 'hyde'). Default 'raw'. */
      queryMode?: RetrievalQueryMode
      /** Run a Voyage rerank pass over the fused candidates. Default false. */
      rerank?: boolean
      /** Rerank model override (default 'rerank-2.5'). */
      rerankModel?: string
    }
  ): Promise<RetrievalSearchResult>
  chunks(
    ref: FilingRef & { item?: string; limit?: number; offset?: number }
  ): Promise<{ total: number; chunks: RetrievalChunk[] }>
  embedQuery(input: { query: string }): Promise<RetrievalQueryEmbedding>
  /** Preview a query transform (rewrite/HyDE) without running a search. Needs the Anthropic key. */
  transformQuery(input: { query: string; mode: 'rewrite' | 'hyde' }): Promise<RetrievalTransform>
  /**
   * Have an LLM judge assess how well a search result lines up with the query
   * (per-hit relevance + overall answerability) and, when a transform ran, how
   * good the rewrite / HyDE was. Reasons over chunk TEXT only (scores withheld)
   * — apparent relevance, not factual correctness. Needs the Anthropic key.
   */
  judge(req: RetrievalJudgeRequest): Promise<RetrievalJudgment>
}

/**
 * The e2e finance agent loop, proxied to the sidecar. `ask` runs a multi-round
 * Anthropic tool-use loop that orchestrates the curated agent tools and returns
 * the full inspectable transcript. Needs ANTHROPIC_API_KEY; rejects with a
 * descriptive Error when the sidecar is not ready or the key is missing.
 */
export interface AgentApi {
  status(): Promise<AgentEnvStatus>
  ask(req: AgentAskRequest): Promise<AgentRunResult>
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
  compute: ComputeApi
  retrieval: RetrievalApi
  agent: AgentApi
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
    listTables: 'edgarLive:listTables',
    describeTable: 'edgarLive:describeTable',
    fetchTable: 'edgarLive:fetchTable',
    context: 'edgarLive:context',
    search: 'edgarLive:search'
  },
  compute: {
    evaluate: 'compute:evaluate',
    functions: 'compute:functions'
  },
  retrieval: {
    status: 'retrieval:status',
    listIndexes: 'retrieval:listIndexes',
    buildIndex: 'retrieval:buildIndex',
    deleteIndex: 'retrieval:deleteIndex',
    search: 'retrieval:search',
    chunks: 'retrieval:chunks',
    embedQuery: 'retrieval:embedQuery',
    transformQuery: 'retrieval:transformQuery',
    judge: 'retrieval:judge'
  },
  agent: {
    status: 'agent:status',
    ask: 'agent:ask'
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
