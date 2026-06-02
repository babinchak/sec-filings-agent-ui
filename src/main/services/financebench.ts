import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type {
  CuratedDetail,
  FailureMode,
  FinanceBenchEvidence,
  FinanceBenchRecord,
  FinanceBenchSource
} from '../../shared/ipc'
import { getEngineDir } from './config'

// FinanceBench data service.
// Channels: fb:list, fb:curatedIds, fb:source.
//
// `list` fetches the upstream patronus-ai open-source dataset, joins the
// companion document-information file on doc_name (gics_sector/doc_type/
// doc_period/doc_link), caches it to userData, and returns FinanceBenchRecord[];
// `refresh` (or a missing cache) re-fetches from GitHub.
// `curatedIds` reads the engine starter jsonl and returns EvalRecord.question_id
// values for badging -- returns [] when the file is absent (do NOT throw).
// `source` returns provenance { url, cachedAt|null, count }.

const RAW_URL =
  'https://raw.githubusercontent.com/patronus-ai/financebench/main/data/financebench_open_source.jsonl'
const DOC_INFO_URL =
  'https://raw.githubusercontent.com/patronus-ai/financebench/main/data/financebench_document_information.jsonl'

const CACHE_FILE = 'financebench_open_source.jsonl'
const META_FILE = 'financebench_meta.json'

interface CacheMeta {
  url: string
  cachedAt: string
  count: number
}

function cachePath(): string {
  return join(app.getPath('userData'), CACHE_FILE)
}

function metaPath(): string {
  return join(app.getPath('userData'), META_FILE)
}

/** Parse newline-delimited JSON into an array of typed records. Throws on a malformed line. */
function parseJsonl<T>(text: string): T[] {
  const records: T[] = []
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    try {
      records.push(JSON.parse(line) as T)
    } catch (err) {
      throw new Error(
        `Failed to parse FinanceBench JSONL at line ${i + 1}: ${(err as Error).message}`
      )
    }
  }
  return records
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { Accept: 'text/plain' } })
  if (!res.ok) {
    throw new Error(`Fetch failed for ${url}: HTTP ${res.status} ${res.statusText}`)
  }
  return res.text()
}

// Raw shape of an upstream open-source record (fields we read off the wire).
interface RawOpenSourceRecord {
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
}

// Raw shape of a companion document-information record (the join source).
interface RawDocInfoRecord {
  doc_name: string
  gics_sector?: string | null
  doc_type?: string | null
  doc_period?: number | string | null
  doc_link?: string | null
}

function toDocPeriod(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** Fetch both upstream files, join on doc_name, and return the merged records. */
async function fetchAndMerge(): Promise<FinanceBenchRecord[]> {
  const [openSourceText, docInfoText] = await Promise.all([
    fetchText(RAW_URL),
    fetchText(DOC_INFO_URL)
  ])

  const openSource = parseJsonl<RawOpenSourceRecord>(openSourceText)
  const docInfo = parseJsonl<RawDocInfoRecord>(docInfoText)

  const docInfoByName = new Map<string, RawDocInfoRecord>()
  for (const info of docInfo) {
    if (info.doc_name) docInfoByName.set(info.doc_name, info)
  }

  return openSource.map((rec) => {
    const info = docInfoByName.get(rec.doc_name)
    return {
      financebench_id: rec.financebench_id,
      company: rec.company,
      doc_name: rec.doc_name,
      question_type: rec.question_type,
      question_reasoning: rec.question_reasoning ?? null,
      domain_question_num: rec.domain_question_num ?? null,
      question: rec.question,
      answer: rec.answer,
      justification: rec.justification ?? null,
      dataset_subset_label: rec.dataset_subset_label,
      evidence: Array.isArray(rec.evidence) ? rec.evidence : [],
      gics_sector: info?.gics_sector ?? null,
      doc_type: info?.doc_type ?? null,
      doc_period: toDocPeriod(info?.doc_period),
      doc_link: info?.doc_link ?? null
    }
  })
}

function writeCache(records: FinanceBenchRecord[]): CacheMeta {
  const jsonl = records.map((r) => JSON.stringify(r)).join('\n')
  writeFileSync(cachePath(), jsonl, 'utf-8')
  const meta: CacheMeta = {
    url: RAW_URL,
    cachedAt: new Date().toISOString(),
    count: records.length
  }
  writeFileSync(metaPath(), JSON.stringify(meta, null, 2), 'utf-8')
  return meta
}

function readCache(): FinanceBenchRecord[] | null {
  const path = cachePath()
  if (!existsSync(path)) return null
  // A malformed cache is a real error (no silent fallback on parse failure).
  return parseJsonl<FinanceBenchRecord>(readFileSync(path, 'utf-8'))
}

function readMeta(): CacheMeta | null {
  const path = metaPath()
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as Partial<CacheMeta>
    if (parsed && typeof parsed.cachedAt === 'string' && typeof parsed.count === 'number') {
      return { url: parsed.url ?? RAW_URL, cachedAt: parsed.cachedAt, count: parsed.count }
    }
  } catch {
    // missing/corrupt meta -> treat as no provenance
  }
  return null
}

/**
 * Return the FinanceBench dataset. Serves the userData cache unless `refresh`
 * is set or the cache is missing, in which case it re-fetches + merges from
 * GitHub and rewrites the cache.
 */
export async function list(opts?: { refresh?: boolean }): Promise<FinanceBenchRecord[]> {
  if (!opts?.refresh) {
    const cached = readCache()
    if (cached) return cached
  }
  const records = await fetchAndMerge()
  writeCache(records)
  return records
}

// Raw shape of an engine EvalRecord line in financebench_starter.jsonl (the
// curation labels we surface; result/run fields are ignored here).
interface RawStarterRecord {
  question_id?: string
  gold_answer?: string | null
  gold_evidence?: string | null
  failure_mode?: string | null
  ticker?: string | null
  fiscal_year?: number | null
  doc_name?: string | null
  question_type?: string | null
}

/** Read + parse the engine's curated starter set. Returns [] when the file is absent. */
function readStarterRecords(): RawStarterRecord[] {
  const path = join(getEngineDir(), 'data', 'eval_sets', 'financebench_starter.jsonl')
  if (!existsSync(path)) return []
  return parseJsonl<RawStarterRecord>(readFileSync(path, 'utf-8'))
}

/**
 * Return the curated starter set's question_id values (each === an upstream
 * financebench_id), used to badge "in our corpus". [] when the file is absent.
 */
export async function curatedIds(): Promise<string[]> {
  const ids: string[] = []
  for (const rec of readStarterRecords()) {
    if (typeof rec.question_id === 'string' && rec.question_id) ids.push(rec.question_id)
  }
  return ids
}

/**
 * Return the curated detail (gold answer/evidence, failure mode, ticker, fiscal
 * year) for one question, joined from the engine's starter set by id. Returns
 * null when the question is not in the curated set (or the file is absent).
 */
export async function curatedDetail(id: string): Promise<CuratedDetail | null> {
  if (!id) return null
  for (const rec of readStarterRecords()) {
    if (rec.question_id === id) {
      return {
        questionId: id,
        goldAnswer: rec.gold_answer ?? null,
        goldEvidence: rec.gold_evidence ?? null,
        failureMode: (rec.failure_mode ?? null) as FailureMode | null,
        ticker: rec.ticker ?? null,
        fiscalYear: rec.fiscal_year ?? null,
        docName: rec.doc_name ?? null,
        questionType: rec.question_type ?? null
      }
    }
  }
  return null
}

/** Provenance for the cached dataset: { url, cachedAt|null, count }. */
export async function source(): Promise<FinanceBenchSource> {
  const meta = readMeta()
  if (meta) return { url: meta.url, cachedAt: meta.cachedAt, count: meta.count }
  return { url: RAW_URL, cachedAt: null, count: 0 }
}
