import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { CompanyMatch, FilingDocument, FilingRow } from '../../shared/ipc'
import { getEdgarUserAgent } from './config'

// All EDGAR HTTP lives here in main. Every request to www.sec.gov /
// data.sec.gov MUST send an explicit identifying User-Agent (SEC 403s generic
// UAs) plus Accept-Encoding: gzip, deflate, and the whole client is throttled
// to <= 10 req/s globally (we serialize requests with a small inter-request
// gap, which is well under the limit for the handful of calls a page makes).

const HOSTS = {
  www: 'https://www.sec.gov',
  data: 'https://data.sec.gov'
}

const COMPANY_TICKERS_URL = `${HOSTS.www}/files/company_tickers.json`
const DEFAULT_FORMS = ['10-K', '10-Q', '8-K']
const DEFAULT_LIMIT = 50
const SEARCH_LIMIT = 25
const MIN_REQUEST_GAP_MS = 110 // ~9 req/s ceiling, comfortably under SEC's 10/s
const COMPANY_TICKERS_TTL_MS = 24 * 60 * 60 * 1000 // 1 day

// ---------------------------------------------------------------------------
// Throttled fetch (serialized, identifying User-Agent on every request)
// ---------------------------------------------------------------------------

let chain: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0

async function throttledFetchJson<T>(url: string): Promise<T> {
  const run = async (): Promise<T> => {
    const wait = MIN_REQUEST_GAP_MS - (Date.now() - lastRequestAt)
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    lastRequestAt = Date.now()
    const res = await fetch(url, {
      headers: {
        'User-Agent': getEdgarUserAgent(),
        'Accept-Encoding': 'gzip, deflate',
        Accept: 'application/json'
      }
    })
    if (!res.ok) {
      throw new Error(`EDGAR request failed (${res.status} ${res.statusText}) for ${url}`)
    }
    return (await res.json()) as T
  }
  // Serialize against the shared chain so we never exceed the rate limit even
  // across concurrent IPC calls. Each request waits for the prior to settle.
  const next = chain.then(run, run)
  chain = next.catch(() => undefined)
  return next
}

// ---------------------------------------------------------------------------
// company_tickers.json (cached to userData)
// ---------------------------------------------------------------------------

interface CompanyTickerEntry {
  cik_str: number
  ticker: string
  title: string
}

interface TickersCache {
  fetchedAt: number
  entries: CompanyTickerEntry[]
}

function tickersCachePath(): string {
  return join(app.getPath('userData'), 'company_tickers.json')
}

function readTickersCache(): TickersCache | null {
  const path = tickersCachePath()
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as Partial<TickersCache>
    if (parsed && typeof parsed.fetchedAt === 'number' && Array.isArray(parsed.entries)) {
      return { fetchedAt: parsed.fetchedAt, entries: parsed.entries as CompanyTickerEntry[] }
    }
  } catch {
    // fall through to refetch
  }
  return null
}

function writeTickersCache(cache: TickersCache): void {
  try {
    writeFileSync(tickersCachePath(), JSON.stringify(cache), 'utf-8')
  } catch {
    // a failed cache write is non-fatal; we just refetch next time
  }
}

async function loadCompanyTickers(): Promise<CompanyTickerEntry[]> {
  const cached = readTickersCache()
  if (cached && Date.now() - cached.fetchedAt < COMPANY_TICKERS_TTL_MS) {
    return cached.entries
  }
  // The master file is an object keyed by '0','1',... -> Object.values().
  const raw = await throttledFetchJson<Record<string, CompanyTickerEntry>>(COMPANY_TICKERS_URL)
  const entries = Object.values(raw).filter(
    (e): e is CompanyTickerEntry =>
      e != null && typeof e.cik_str === 'number' && typeof e.ticker === 'string'
  )
  writeTickersCache({ fetchedAt: Date.now(), entries })
  return entries
}

function padCik(cikInt: number | string): string {
  return String(cikInt).padStart(10, '0')
}

// ---------------------------------------------------------------------------
// searchCompanies
// ---------------------------------------------------------------------------

export async function searchCompanies(query: string): Promise<CompanyMatch[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const entries = await loadCompanyTickers()
  const upper = q.toUpperCase()
  const lower = q.toLowerCase()

  // Rank: exact ticker > ticker prefix > name prefix > ticker substring > name substring.
  function rank(entry: CompanyTickerEntry): number {
    const ticker = entry.ticker.toUpperCase()
    const name = entry.title.toLowerCase()
    if (ticker === upper) return 0
    if (ticker.startsWith(upper)) return 1
    if (name.startsWith(lower)) return 2
    if (ticker.includes(upper)) return 3
    if (name.includes(lower)) return 4
    return Number.POSITIVE_INFINITY
  }

  const ranked = entries
    .map((entry) => ({ entry, score: rank(entry) }))
    .filter((r) => Number.isFinite(r.score))
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score
      return a.entry.ticker.localeCompare(b.entry.ticker)
    })
    .slice(0, SEARCH_LIMIT)

  return ranked.map(({ entry }) => ({
    cik: padCik(entry.cik_str),
    ticker: entry.ticker,
    name: entry.title
  }))
}

// ---------------------------------------------------------------------------
// listFilings
// ---------------------------------------------------------------------------

interface SubmissionsRecent {
  accessionNumber?: string[]
  filingDate?: string[]
  reportDate?: string[]
  form?: string[]
  primaryDocument?: string[]
  primaryDocDescription?: string[]
}

interface SubmissionsResponse {
  cik?: string
  filings?: {
    recent?: SubmissionsRecent
  }
}

export async function listFilings(opts: {
  cik: string
  forms?: string[]
  limit?: number
}): Promise<FilingRow[]> {
  const cikInt = Number(String(opts.cik).replace(/\D/g, ''))
  if (!Number.isFinite(cikInt) || cikInt <= 0) return []
  const cik10 = padCik(cikInt)
  const forms = opts.forms && opts.forms.length > 0 ? opts.forms : DEFAULT_FORMS
  const formSet = new Set(forms)
  const limit = opts.limit && opts.limit > 0 ? opts.limit : DEFAULT_LIMIT

  const url = `${HOSTS.data}/submissions/CIK${cik10}.json`
  const data = await throttledFetchJson<SubmissionsResponse>(url)
  const recent = data.filings?.recent
  if (!recent || !recent.accessionNumber) return []

  // filings.recent is COLUMN-oriented: parallel arrays of equal length. Index i
  // across every array describes one filing -> zip them together.
  const accessions = recent.accessionNumber
  const rows: FilingRow[] = []
  for (let i = 0; i < accessions.length; i++) {
    const form = recent.form?.[i] ?? ''
    if (!formSet.has(form)) continue
    const accessionNumber = accessions[i] ?? ''
    const accessionNoDashes = accessionNumber.replace(/-/g, '')
    const primaryDocument = recent.primaryDocument?.[i] ?? ''
    const folder = `${HOSTS.www}/Archives/edgar/data/${cikInt}/${accessionNoDashes}`
    rows.push({
      form,
      filingDate: recent.filingDate?.[i] ?? '',
      reportDate: recent.reportDate?.[i] ?? '',
      accessionNumber,
      accessionNoDashes,
      primaryDocument,
      primaryDocDescription: recent.primaryDocDescription?.[i] ?? '',
      indexUrl: `${folder}/${accessionNumber}-index.htm`,
      primaryDocUrl: primaryDocument ? `${folder}/${primaryDocument}` : `${folder}/`
    })
    if (rows.length >= limit) break
  }
  return rows
}

// ---------------------------------------------------------------------------
// getFilingDocuments
// ---------------------------------------------------------------------------

interface IndexItem {
  name?: string
  type?: string
  size?: string
  'last-modified'?: string
}

interface IndexResponse {
  directory?: {
    item?: IndexItem[]
  }
}

/**
 * Infer a human-readable file type from the extension. The `type` field in
 * index.json items is a UI icon name (e.g. 'text.gif'), NOT a real MIME type.
 */
function describeExtension(name: string): string {
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
  switch (ext) {
    case 'htm':
    case 'html':
      return 'HTML'
    case 'xml':
      return 'XML'
    case 'xsd':
      return 'XSD'
    case 'txt':
      return 'Text'
    case 'pdf':
      return 'PDF'
    case 'json':
      return 'JSON'
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif':
      return 'Image'
    case 'zip':
      return 'Archive'
    case 'css':
      return 'CSS'
    default:
      return ext ? ext.toUpperCase() : 'File'
  }
}

export async function getFilingDocuments(opts: {
  cik: string
  accession: string
}): Promise<FilingDocument[]> {
  const cikInt = Number(String(opts.cik).replace(/\D/g, ''))
  if (!Number.isFinite(cikInt) || cikInt <= 0) return []
  const accNoDash = opts.accession.replace(/-/g, '')
  if (!accNoDash) return []

  const folder = `${HOSTS.www}/Archives/edgar/data/${cikInt}/${accNoDash}`
  const data = await throttledFetchJson<IndexResponse>(`${folder}/index.json`)
  const items = data.directory?.item ?? []

  return items
    .filter((item) => typeof item.name === 'string' && item.name)
    .map((item) => {
      const name = item.name as string
      return {
        name,
        type: describeExtension(name),
        description: item['last-modified'] ?? '',
        url: `${folder}/${name}`
      }
    })
}
