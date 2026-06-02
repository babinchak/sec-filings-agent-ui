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
// window.api surface (the typed preload contextBridge contract)
// ---------------------------------------------------------------------------

export interface AppApi {
  getKeyStatus(): Promise<Record<string, boolean>>
  getEdgarIdentity(): Promise<string>
  getEngineDir(): Promise<string>
  setEngineDir(dir: string): Promise<void>
  setSecret(key: string, value: string): Promise<void>
  importEnv(path?: string): Promise<{ imported: string[] }>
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
}

/** Canonical IPC channel names (single source of truth for main + preload). */
export const IpcChannels = {
  app: {
    getKeyStatus: 'app:keyStatus',
    getEdgarIdentity: 'app:edgarIdentity',
    getEngineDir: 'app:getEngineDir',
    setEngineDir: 'app:setEngineDir',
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
