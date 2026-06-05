import type {
  FilingRef,
  LiveChunkStats,
  LiveContext,
  LiveFilingCandidate,
  LiveFilingMeta,
  LiveFinancialStatement,
  LiveGrep,
  LiveItem,
  LiveItems,
  LiveMargin,
  LiveRenderSummary,
  LiveSearch,
  LiveSections,
  LiveStructure,
  LiveTableCatalog,
  LiveTableGrid,
  LiveTableMarkdown,
  LiveTableSchema,
  LiveTotals,
  LiveXbrlQuery,
  StatementKind
} from '../../shared/ipc'
import { sidecarPost } from './sidecar'

// Thin typed wrappers over the sidecar's /edgar/* routes. Each EdgarLiveApi
// method maps 1:1 to `POST /edgar/<method>` — the args object is the JSON body
// and the DTO is the JSON response. All transport/readiness concerns (spawn,
// token header, error surfacing) live in sidecar.ts; these just name routes.

export function listFilings(ref: FilingRef & { years?: number[] }): Promise<LiveFilingCandidate[]> {
  return sidecarPost<LiveFilingCandidate[]>('/edgar/listFilings', ref)
}

export function resolveFiling(ref: FilingRef): Promise<LiveFilingMeta> {
  return sidecarPost<LiveFilingMeta>('/edgar/resolveFiling', ref)
}

export function metadata(ref: FilingRef): Promise<LiveFilingMeta> {
  return sidecarPost<LiveFilingMeta>('/edgar/metadata', ref)
}

export function renderSummary(ref: FilingRef): Promise<LiveRenderSummary> {
  return sidecarPost<LiveRenderSummary>('/edgar/renderSummary', ref)
}

export function sections(ref: FilingRef): Promise<LiveSections> {
  return sidecarPost<LiveSections>('/edgar/sections', ref)
}

export function items(ref: FilingRef): Promise<LiveItems> {
  return sidecarPost<LiveItems>('/edgar/items', ref)
}

export function item(ref: FilingRef & { label: string }): Promise<LiveItem> {
  return sidecarPost<LiveItem>('/edgar/item', ref)
}

export function structure(ref: FilingRef): Promise<LiveStructure> {
  return sidecarPost<LiveStructure>('/edgar/structure', ref)
}

export function grep(ref: FilingRef & { query: string }): Promise<LiveGrep> {
  return sidecarPost<LiveGrep>('/edgar/grep', ref)
}

export function financials(
  ref: FilingRef & { statement: StatementKind }
): Promise<LiveFinancialStatement> {
  return sidecarPost<LiveFinancialStatement>('/edgar/financials', ref)
}

export function lineItemMargin(ref: FilingRef): Promise<LiveMargin> {
  return sidecarPost<LiveMargin>('/edgar/lineItemMargin', ref)
}

export function totals(ref: FilingRef): Promise<LiveTotals> {
  return sidecarPost<LiveTotals>('/edgar/totals', ref)
}

export function xbrlQuery(
  ref: FilingRef & {
    concept?: string
    label?: string
    exact?: boolean
    dimension?: string
    periodEnd?: string
  }
): Promise<LiveXbrlQuery> {
  return sidecarPost<LiveXbrlQuery>('/edgar/xbrlQuery', ref)
}

export function chunkStats(ref: FilingRef): Promise<LiveChunkStats> {
  return sidecarPost<LiveChunkStats>('/edgar/chunkStats', ref)
}

export function tableMarkdown(ref: FilingRef): Promise<LiveTableMarkdown> {
  return sidecarPost<LiveTableMarkdown>('/edgar/tableMarkdown', ref)
}

export function listTables(ref: FilingRef): Promise<LiveTableCatalog> {
  return sidecarPost<LiveTableCatalog>('/edgar/listTables', ref)
}

export function describeTable(
  ref: FilingRef & { tableId: string; sampleRows?: number }
): Promise<LiveTableSchema> {
  return sidecarPost<LiveTableSchema>('/edgar/describeTable', ref)
}

export function fetchTable(ref: FilingRef & { tableId: string }): Promise<LiveTableGrid> {
  return sidecarPost<LiveTableGrid>('/edgar/fetchTable', ref)
}

export function context(ref: FilingRef): Promise<LiveContext> {
  return sidecarPost<LiveContext>('/edgar/context', ref)
}

export function search(opts: {
  query: string
  forms?: string
  limit?: number
}): Promise<LiveSearch> {
  return sidecarPost<LiveSearch>('/edgar/search', opts)
}
