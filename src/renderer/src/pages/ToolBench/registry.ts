// The tool registry: every tool the agent has access to, as a typed ToolDef.
//
// Scope: the agent's actual capability surface — edgarLive (parse/read/extract a
// filing), compute (deterministic table math), retrieval (our hybrid stack), and
// edgar (direct SEC discovery). App/sidecar/financebench channels are app/dataset
// plumbing, not agent tools, so they are intentionally excluded. retrieval.judge
// is also omitted: it consumes a prior search result (a hits array) rather than
// hand-authored args, and is exercised from the Retrieval Lab instead.
//
// Each `run` closure reads the args bag through the typed extractors below — so a
// missing/invalid argument throws a clear Error and the renderer→window.api call
// site stays fully typed (no `any`).

import type { FilingRef, RetrievalQueryMode, StatementKind } from '@shared/ipc'
import type { ToolArgs, ToolDef, ToolField } from './types'

// --- typed argument extractors ---------------------------------------------

function reqStr(args: ToolArgs, key: string): string {
  const v = args[key]
  if (typeof v === 'string' && v.trim() !== '') return v.trim()
  throw new Error(`Missing required field: ${key}`)
}

function optStr(args: ToolArgs, key: string): string | undefined {
  const v = args[key]
  if (typeof v === 'string' && v.trim() !== '') return v.trim()
  return undefined
}

function reqNum(args: ToolArgs, key: string): number {
  const v = args[key]
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) throw new Error(`Missing or invalid number field: ${key}`)
  return n
}

function optNum(args: ToolArgs, key: string): number | undefined {
  const v = args[key]
  if (v === undefined || v === null || v === '') return undefined
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : undefined
}

function optBool(args: ToolArgs, key: string): boolean | undefined {
  const v = args[key]
  return typeof v === 'boolean' ? v : undefined
}

function optNumList(args: ToolArgs, key: string): number[] | undefined {
  const v = args[key]
  if (typeof v !== 'string' || v.trim() === '') return undefined
  const out = v
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n))
  return out.length > 0 ? out : undefined
}

function optStrList(args: ToolArgs, key: string): string[] | undefined {
  const v = args[key]
  if (typeof v !== 'string' || v.trim() === '') return undefined
  const out = v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return out.length > 0 ? out : undefined
}

function enumStr<T extends string>(
  args: ToolArgs,
  key: string,
  allowed: readonly T[],
  required = false
): T | undefined {
  const v = args[key]
  if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T
  if (required) throw new Error(`Missing or invalid required field: ${key}`)
  return undefined
}

/** Parse a `json`-kind field into a name -> number record (compute bindings). */
function optRecordNum(args: ToolArgs, key: string): Record<string, number> | undefined {
  const v = args[key]
  if (typeof v !== 'string' || v.trim() === '') return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(v)
  } catch {
    throw new Error(
      `Field "${key}" must be valid JSON (e.g. {"revenue": 52862, "netIncome": 7514}).`
    )
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Field "${key}" must be a JSON object mapping name -> number.`)
  }
  const out: Record<string, number> = {}
  for (const [k, val] of Object.entries(parsed)) {
    const n = typeof val === 'number' ? val : Number(val)
    if (!Number.isFinite(n)) throw new Error(`Binding "${k}" must be a number.`)
    out[k] = n
  }
  return out
}

/** Build the shared filing ref from the merged args (form defaults to 10-K). */
function filingRef(args: ToolArgs): FilingRef {
  return {
    ticker: reqStr(args, 'ticker').toUpperCase(),
    fiscalYear: reqNum(args, 'fiscalYear'),
    form: optStr(args, 'form') ?? '10-K'
  }
}

const STATEMENTS: readonly StatementKind[] = ['income_statement', 'balance_sheet', 'cash_flow']
const QUERY_MODES: readonly RetrievalQueryMode[] = ['raw', 'rewrite', 'hyde']
const TRANSFORM_MODES = ['rewrite', 'hyde'] as const

// --- reusable field fragments ----------------------------------------------

const fTableId: ToolField = {
  name: 'tableId',
  kind: 'tableId',
  label: 'Table id',
  required: true,
  default: 'statement:income_statement',
  help: 'statement:<kind> or block:<i>. Use "Load tables" to pick one from the live catalog.'
}

// --- the registry ----------------------------------------------------------

export const TOOLS: ToolDef[] = [
  // ----- edgarLive (parse / read / extract one filing) ---------------------
  {
    id: 'edgarLive.listFilings',
    ns: 'edgarLive',
    name: 'listFilings',
    summary:
      'Candidate filings for the ticker across one or more years (before picking by period).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [
      {
        name: 'years',
        kind: 'numberList',
        label: 'Years (optional)',
        placeholder: '2022, 2023',
        help: 'Comma-separated. Defaults to the target year and the year after.'
      }
    ],
    result: { kind: 'live', method: 'listFilings' },
    run: (a) =>
      window.api.edgarLive.listFilings({
        ...filingRef(a),
        years: optNumList(a, 'years')
      })
  },
  {
    id: 'edgarLive.resolveFiling',
    ns: 'edgarLive',
    name: 'resolveFiling',
    summary: 'Resolve + parse the one filing by period_of_report; returns its citation metadata.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'resolveFiling' },
    run: (a) => window.api.edgarLive.resolveFiling(filingRef(a))
  },
  {
    id: 'edgarLive.metadata',
    ns: 'edgarLive',
    name: 'metadata',
    summary: 'Plain filing facts: company, CIK, accession, form, dates, primary doc, URL.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'metadata' },
    run: (a) => window.api.edgarLive.metadata(filingRef(a))
  },
  {
    id: 'edgarLive.renderSummary',
    ns: 'edgarLive',
    name: 'renderSummary',
    summary: 'Lengths of the text / markdown / html renderings + the first markdown headings.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'renderSummary' },
    run: (a) => window.api.edgarLive.renderSummary(filingRef(a))
  },
  {
    id: 'edgarLive.sections',
    ns: 'edgarLive',
    name: 'sections',
    summary: 'Char counts for Business / Risk Factors / MD&A + a Business preview.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'sections' },
    run: (a) => window.api.edgarLive.sections(filingRef(a))
  },
  {
    id: 'edgarLive.items',
    ns: 'edgarLive',
    name: 'items',
    summary: 'The sorted-unique Item labels present in the filing.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'items' },
    run: (a) => window.api.edgarLive.items(filingRef(a))
  },
  {
    id: 'edgarLive.item',
    ns: 'edgarLive',
    name: 'item',
    summary: "One Item's text addressed by label (preview capped).",
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [
      {
        name: 'label',
        kind: 'text',
        label: 'Item label',
        required: true,
        default: 'Item 1A',
        placeholder: 'Item 1A'
      }
    ],
    result: { kind: 'live', method: 'item' },
    run: (a) => window.api.edgarLive.item({ ...filingRef(a), label: reqStr(a, 'label') })
  },
  {
    id: 'edgarLive.structure',
    ns: 'edgarLive',
    name: 'structure',
    summary: 'The inferred Parts -> Items outline, rendered to plain text.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'structure' },
    run: (a) => window.api.edgarLive.structure(filingRef(a))
  },
  {
    id: 'edgarLive.grep',
    ns: 'edgarLive',
    name: 'grep',
    summary: "Keyword search within the one filing's prose (matches capped).",
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [
      {
        name: 'query',
        kind: 'text',
        label: 'Query',
        required: true,
        placeholder: 'Membership Rewards'
      }
    ],
    result: { kind: 'live', method: 'grep' },
    run: (a) => window.api.edgarLive.grep({ ...filingRef(a), query: reqStr(a, 'query') })
  },
  {
    id: 'edgarLive.financials',
    ns: 'edgarLive',
    name: 'financials',
    summary: 'One financial statement projected to label + dimension + one period column.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [
      {
        name: 'statement',
        kind: 'statement',
        label: 'Statement',
        required: true,
        default: 'income_statement'
      }
    ],
    result: { kind: 'live', method: 'financials' },
    run: (a) =>
      window.api.edgarLive.financials({
        ...filingRef(a),
        statement: enumStr(a, 'statement', STATEMENTS, true) as StatementKind
      })
  },
  {
    id: 'edgarLive.lineItemMargin',
    ns: 'edgarLive',
    name: 'lineItemMargin',
    summary: 'The derived net-profit-margin example (two grounded cells -> a ratio).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'lineItemMargin' },
    run: (a) => window.api.edgarLive.lineItemMargin(filingRef(a))
  },
  {
    id: 'edgarLive.totals',
    ns: 'edgarLive',
    name: 'totals',
    summary: 'Convenience-getter totals (exposes the bank get_revenue() gotcha).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'totals' },
    run: (a) => window.api.edgarLive.totals(filingRef(a))
  },
  {
    id: 'edgarLive.xbrlQuery',
    ns: 'edgarLive',
    name: 'xbrlQuery',
    summary:
      'Query XBRL facts by concept tag and/or human label, optionally along a dimension axis.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [
      {
        name: 'concept',
        kind: 'text',
        label: 'Concept (optional)',
        placeholder: 'us-gaap:RevenuesNetOfInterestExpense'
      },
      { name: 'label', kind: 'text', label: 'Label (optional)', placeholder: 'Net income' },
      { name: 'exact', kind: 'bool', label: 'Exact label match' },
      {
        name: 'dimension',
        kind: 'text',
        label: 'Dimension axis (optional)',
        placeholder: 'srt_StatementGeographicalAxis'
      },
      { name: 'periodEnd', kind: 'text', label: 'Period end (optional)', placeholder: '2022-12-31' }
    ],
    result: { kind: 'live', method: 'xbrlQuery' },
    run: (a) =>
      window.api.edgarLive.xbrlQuery({
        ...filingRef(a),
        concept: optStr(a, 'concept'),
        label: optStr(a, 'label'),
        exact: optBool(a, 'exact'),
        dimension: optStr(a, 'dimension'),
        periodEnd: optStr(a, 'periodEnd')
      })
  },
  {
    id: 'edgarLive.chunkStats',
    ns: 'edgarLive',
    name: 'chunkStats',
    summary: 'Table-aware chunker stats: chunk count, avg chars, table-chunk count.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'chunkStats' },
    run: (a) => window.api.edgarLive.chunkStats(filingRef(a))
  },
  {
    id: 'edgarLive.tableMarkdown',
    ns: 'edgarLive',
    name: 'tableMarkdown',
    summary: 'A single financial table rendered to markdown (numbers intact).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'tableMarkdown' },
    run: (a) => window.api.edgarLive.tableMarkdown(filingRef(a))
  },
  {
    id: 'edgarLive.listTables',
    ns: 'edgarLive',
    name: 'listTables',
    summary:
      'Enumerate EVERY table in the filing as cheap shape-only descriptors (no cell values).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'listTables' },
    run: (a) => window.api.edgarLive.listTables(filingRef(a))
  },
  {
    id: 'edgarLive.describeTable',
    ns: 'edgarLive',
    name: 'describeTable',
    summary: "Inspect one table's schema: columns + ALL row labels + a few sample rows.",
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [
      fTableId,
      { name: 'sampleRows', kind: 'number', label: 'Sample rows (optional)', placeholder: '3' }
    ],
    result: { kind: 'live', method: 'describeTable' },
    run: (a) =>
      window.api.edgarLive.describeTable({
        ...filingRef(a),
        tableId: reqStr(a, 'tableId'),
        sampleRows: optNum(a, 'sampleRows')
      })
  },
  {
    id: 'edgarLive.fetchTable',
    ns: 'edgarLive',
    name: 'fetchTable',
    summary: 'Materialize one table as a fully addressable multi-period grid (the math surface).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [fTableId],
    result: { kind: 'live', method: 'fetchTable' },
    run: (a) => window.api.edgarLive.fetchTable({ ...filingRef(a), tableId: reqStr(a, 'tableId') })
  },
  {
    id: 'edgarLive.context',
    ns: 'edgarLive',
    name: 'context',
    summary: 'The ~900-char LLM-ready summary header (to_context).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'live', method: 'context' },
    run: (a) => window.api.edgarLive.context(filingRef(a))
  },
  {
    id: 'edgarLive.search',
    ns: 'edgarLive',
    name: 'search',
    summary: 'LIVE full-text search across ALL of EDGAR (ignores the filing target).',
    transport: 'sidecar',
    usesFilingRef: false,
    fields: [
      {
        name: 'query',
        kind: 'text',
        label: 'Query',
        required: true,
        placeholder: '"net interest margin"'
      },
      { name: 'forms', kind: 'text', label: 'Forms (optional)', placeholder: '10-K' },
      { name: 'limit', kind: 'number', label: 'Limit (optional)', placeholder: '5' }
    ],
    result: { kind: 'live', method: 'search' },
    run: (a) =>
      window.api.edgarLive.search({
        query: reqStr(a, 'query'),
        forms: optStr(a, 'forms'),
        limit: optNum(a, 'limit')
      })
  },

  // ----- compute (deterministic table math) --------------------------------
  {
    id: 'compute.evaluate',
    ns: 'compute',
    name: 'evaluate',
    summary: 'Evaluate one expression over named numeric bindings, with a post-order trace.',
    transport: 'sidecar',
    usesFilingRef: false,
    fields: [
      {
        name: 'expression',
        kind: 'longtext',
        label: 'Expression',
        required: true,
        placeholder: 'netIncome / revenue',
        help: 'Reference binding names directly, e.g. (a - b) / b.'
      },
      {
        name: 'bindings',
        kind: 'json',
        label: 'Bindings (JSON name -> number)',
        placeholder: '{ "netIncome": 7514, "revenue": 52862 }',
        help: 'A JSON object mapping each name in the expression to a number.'
      }
    ],
    result: { kind: 'compute' },
    run: (a) =>
      window.api.compute.evaluate({
        expression: reqStr(a, 'expression'),
        bindings: optRecordNum(a, 'bindings')
      })
  },
  {
    id: 'compute.functions',
    ns: 'compute',
    name: 'functions',
    summary: 'The built-in functions the evaluator understands (the operation palette).',
    transport: 'sidecar',
    usesFilingRef: false,
    fields: [],
    result: { kind: 'json' },
    run: () => window.api.compute.functions()
  },

  // ----- retrieval (our hybrid stack) --------------------------------------
  {
    id: 'retrieval.status',
    ns: 'retrieval',
    name: 'status',
    summary: 'Environment + index-inventory snapshot (keys set, models, persisted indexes).',
    transport: 'sidecar',
    usesFilingRef: false,
    fields: [],
    result: { kind: 'json' },
    run: () => window.api.retrieval.status()
  },
  {
    id: 'retrieval.listIndexes',
    ns: 'retrieval',
    name: 'listIndexes',
    summary: 'Metadata for every persisted per-filing index.',
    transport: 'sidecar',
    usesFilingRef: false,
    fields: [],
    result: { kind: 'json' },
    run: () => window.api.retrieval.listIndexes()
  },
  {
    id: 'retrieval.buildIndex',
    ns: 'retrieval',
    name: 'buildIndex',
    summary: 'Ingest + chunk + embed the filing into a local index (or reuse it).',
    transport: 'sidecar',
    usesFilingRef: true,
    needsKeyHint: 'VOYAGE_API_KEY',
    fields: [{ name: 'rebuild', kind: 'bool', label: 'Rebuild if it exists' }],
    result: { kind: 'json' },
    run: (a) => window.api.retrieval.buildIndex({ ...filingRef(a), rebuild: optBool(a, 'rebuild') })
  },
  {
    id: 'retrieval.deleteIndex',
    ns: 'retrieval',
    name: 'deleteIndex',
    summary: 'Delete the persisted index for the filing target.',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [],
    result: { kind: 'json' },
    run: (a) => window.api.retrieval.deleteIndex(filingRef(a))
  },
  {
    id: 'retrieval.search',
    ns: 'retrieval',
    name: 'search',
    summary: 'Hybrid search with full pre-fusion provenance + optional transform / rerank.',
    transport: 'sidecar',
    usesFilingRef: true,
    needsKeyHint: 'VOYAGE_API_KEY',
    fields: [
      {
        name: 'query',
        kind: 'longtext',
        label: 'Query',
        required: true,
        placeholder: 'geographic revenue by region'
      },
      { name: 'topK', kind: 'number', label: 'topK (optional)', placeholder: '5' },
      { name: 'candidateK', kind: 'number', label: 'candidateK (optional)', placeholder: '40' },
      { name: 'rrfK', kind: 'number', label: 'rrfK (optional)', placeholder: '60' },
      { name: 'denseWeight', kind: 'number', label: 'denseWeight (optional)', placeholder: '1.0' },
      {
        name: 'lexicalWeight',
        kind: 'number',
        label: 'lexicalWeight (optional)',
        placeholder: '1.0'
      },
      { name: 'queryMode', kind: 'queryMode', label: 'Query mode', default: 'raw' },
      { name: 'rerank', kind: 'bool', label: 'Voyage rerank pass' },
      {
        name: 'rerankModel',
        kind: 'text',
        label: 'Rerank model (optional)',
        placeholder: 'rerank-2.5'
      }
    ],
    result: { kind: 'json' },
    run: (a) =>
      window.api.retrieval.search({
        ...filingRef(a),
        query: reqStr(a, 'query'),
        topK: optNum(a, 'topK'),
        candidateK: optNum(a, 'candidateK'),
        rrfK: optNum(a, 'rrfK'),
        denseWeight: optNum(a, 'denseWeight'),
        lexicalWeight: optNum(a, 'lexicalWeight'),
        queryMode: enumStr(a, 'queryMode', QUERY_MODES),
        rerank: optBool(a, 'rerank'),
        rerankModel: optStr(a, 'rerankModel')
      })
  },
  {
    id: 'retrieval.chunks',
    ns: 'retrieval',
    name: 'chunks',
    summary: 'Paginate the persisted chunks for a filing (optionally filtered by Item).',
    transport: 'sidecar',
    usesFilingRef: true,
    fields: [
      { name: 'item', kind: 'text', label: 'Item (optional)', placeholder: 'Item 1A' },
      { name: 'limit', kind: 'number', label: 'Limit (optional)', placeholder: '20' },
      { name: 'offset', kind: 'number', label: 'Offset (optional)', placeholder: '0' }
    ],
    result: { kind: 'json' },
    run: (a) =>
      window.api.retrieval.chunks({
        ...filingRef(a),
        item: optStr(a, 'item'),
        limit: optNum(a, 'limit'),
        offset: optNum(a, 'offset')
      })
  },
  {
    id: 'retrieval.embedQuery',
    ns: 'retrieval',
    name: 'embedQuery',
    summary: 'Embed a query string with Voyage; returns dim / norm / a preview of the vector.',
    transport: 'sidecar',
    usesFilingRef: false,
    needsKeyHint: 'VOYAGE_API_KEY',
    fields: [
      {
        name: 'query',
        kind: 'longtext',
        label: 'Query',
        required: true,
        placeholder: 'net profit margin'
      }
    ],
    result: { kind: 'json' },
    run: (a) => window.api.retrieval.embedQuery({ query: reqStr(a, 'query') })
  },
  {
    id: 'retrieval.transformQuery',
    ns: 'retrieval',
    name: 'transformQuery',
    summary: 'Preview a rewrite / HyDE transform without running a search.',
    transport: 'sidecar',
    usesFilingRef: false,
    needsKeyHint: 'ANTHROPIC_API_KEY',
    fields: [
      {
        name: 'query',
        kind: 'longtext',
        label: 'Query',
        required: true,
        placeholder: 'what geographies does AmEx operate in?'
      },
      { name: 'mode', kind: 'transformMode', label: 'Mode', required: true, default: 'rewrite' }
    ],
    result: { kind: 'json' },
    run: (a) =>
      window.api.retrieval.transformQuery({
        query: reqStr(a, 'query'),
        mode: enumStr(a, 'mode', TRANSFORM_MODES, true) as 'rewrite' | 'hyde'
      })
  },

  // ----- edgar (direct SEC discovery, no sidecar needed) -------------------
  {
    id: 'edgar.searchCompanies',
    ns: 'edgar',
    name: 'searchCompanies',
    summary: 'Resolve a ticker or company name to CIK matches (company_tickers.json).',
    transport: 'main',
    usesFilingRef: false,
    fields: [
      {
        name: 'query',
        kind: 'text',
        label: 'Query',
        required: true,
        placeholder: 'American Express'
      }
    ],
    result: { kind: 'json' },
    run: (a) => window.api.edgar.searchCompanies(reqStr(a, 'query'))
  },
  {
    id: 'edgar.listFilings',
    ns: 'edgar',
    name: 'listFilings',
    summary: "A company's filings history by CIK (optionally filtered by form).",
    transport: 'main',
    usesFilingRef: false,
    fields: [
      { name: 'cik', kind: 'text', label: 'CIK', required: true, placeholder: '4962' },
      { name: 'forms', kind: 'stringList', label: 'Forms (optional)', placeholder: '10-K, 10-Q' },
      { name: 'limit', kind: 'number', label: 'Limit (optional)', placeholder: '50' }
    ],
    result: { kind: 'json' },
    run: (a) =>
      window.api.edgar.listFilings({
        cik: reqStr(a, 'cik'),
        forms: optStrList(a, 'forms'),
        limit: optNum(a, 'limit')
      })
  },
  {
    id: 'edgar.getFilingDocuments',
    ns: 'edgar',
    name: 'getFilingDocuments',
    summary: "The documents inside a filing's archive folder, by CIK + accession.",
    transport: 'main',
    usesFilingRef: false,
    fields: [
      { name: 'cik', kind: 'text', label: 'CIK', required: true, placeholder: '4962' },
      {
        name: 'accession',
        kind: 'text',
        label: 'Accession',
        required: true,
        placeholder: '0000004962-23-000011'
      }
    ],
    result: { kind: 'json' },
    run: (a) =>
      window.api.edgar.getFilingDocuments({
        cik: reqStr(a, 'cik'),
        accession: reqStr(a, 'accession')
      })
  }
]

/** Display order + labels for the left-rail groups. */
export const GROUP_ORDER: ToolDef['ns'][] = ['edgarLive', 'compute', 'retrieval', 'edgar']

export const GROUP_LABEL: Record<ToolDef['ns'], string> = {
  edgarLive: 'EDGAR Live · sidecar',
  compute: 'Compute · sidecar',
  retrieval: 'Retrieval · sidecar',
  edgar: 'EDGAR · direct'
}

/** Initialize the args bag for a tool from its field defaults. */
export function initArgs(tool: ToolDef): ToolArgs {
  const args: ToolArgs = {}
  for (const f of tool.fields) {
    if (f.default !== undefined) args[f.name] = f.default
    else if (f.kind === 'bool') args[f.name] = false
    else args[f.name] = ''
  }
  return args
}

/** Whether a required field has a usable value (for the Run-enabled check). */
export function fieldFilled(field: ToolField, value: unknown): boolean {
  if (field.kind === 'bool') return true
  if (value === undefined || value === null) return false
  return String(value).trim() !== ''
}
