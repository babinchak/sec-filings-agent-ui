// React Query hooks for the live EDGAR Tools page. All sidecar traffic goes
// renderer -> window.api (preload) -> IPC -> main -> loopback HTTP. These hooks
// own the sidecar lifecycle status + a strongly-typed "run this capability"
// mutation that fans out to the matching EdgarLiveApi method.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'
import type {
  EdgarLiveApi,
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
  SidecarStatus
} from '@shared/ipc'
import type { LiveArgs, LiveMethod } from './catalog'

const SIDECAR_STATUS_KEY = ['edgarLive', 'sidecar', 'status'] as const

/** Build a FilingRef from the lifted target state. Form defaults to 10-K. */
export function toFilingRef(ticker: string, fiscalYear: number): FilingRef {
  return { ticker: ticker.trim().toUpperCase(), fiscalYear, form: '10-K' }
}

/**
 * Poll the sidecar status. Keep polling (every 1.5s) while the process is still
 * coming up; stop once it has settled into a terminal state (ready/error/stopped).
 */
export function useSidecarStatus(): UseQueryResult<SidecarStatus> {
  return useQuery({
    queryKey: SIDECAR_STATUS_KEY,
    queryFn: () => window.api.sidecar.status(),
    refetchInterval: (query) => {
      const state = query.state.data?.state
      return state === 'ready' || state === 'error' ? false : 1500
    }
  })
}

/** Start the sidecar, then invalidate the status query so the strip updates. */
export function useStartSidecar(): UseMutationResult<SidecarStatus, Error, void> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => window.api.sidecar.start(),
    onSuccess: () => qc.invalidateQueries({ queryKey: SIDECAR_STATUS_KEY })
  })
}

/**
 * The union of every DTO an EdgarLiveApi method can resolve to. Used as the
 * mutation result type; the run-capability dispatcher narrows by `method`.
 */
export type LiveResult =
  | LiveFilingCandidate[]
  | LiveFilingMeta
  | LiveRenderSummary
  | LiveSections
  | LiveItems
  | LiveItem
  | LiveStructure
  | LiveGrep
  | LiveFinancialStatement
  | LiveMargin
  | LiveTotals
  | LiveXbrlQuery
  | LiveChunkStats
  | LiveTableMarkdown
  | LiveTableCatalog
  | LiveTableSchema
  | LiveTableGrid
  | LiveContext
  | LiveSearch

/** What a capability card hands the run hook: the target filing + which method + fixed args. */
export interface RunCapabilityInput {
  method: LiveMethod
  ref: FilingRef
  args?: LiveArgs
}

/**
 * Dispatch a capability to the matching EdgarLiveApi method. A discriminated
 * switch on `method` keeps each branch typed to its own argument + DTO shape —
 * no `any`, no string-built channel names in the renderer.
 */
function runLiveCapability(input: RunCapabilityInput): Promise<LiveResult> {
  const { ref, args } = input
  const api: EdgarLiveApi = window.api.edgarLive

  switch (input.method) {
    case 'listFilings':
      return api.listFilings({ ...ref, years: args?.years ?? [ref.fiscalYear, ref.fiscalYear + 1] })
    case 'resolveFiling':
      return api.resolveFiling(ref)
    case 'metadata':
      return api.metadata(ref)
    case 'renderSummary':
      return api.renderSummary(ref)
    case 'sections':
      return api.sections(ref)
    case 'items':
      return api.items(ref)
    case 'item':
      return api.item({ ...ref, label: args?.label ?? 'Item 1A' })
    case 'structure':
      return api.structure(ref)
    case 'grep':
      return api.grep({ ...ref, query: args?.query ?? '' })
    case 'financials':
      return api.financials({ ...ref, statement: args?.statement ?? 'income_statement' })
    case 'lineItemMargin':
      return api.lineItemMargin(ref)
    case 'totals':
      return api.totals(ref)
    case 'xbrlQuery':
      return api.xbrlQuery({
        ...ref,
        concept: args?.concept,
        label: args?.label,
        exact: args?.exact,
        dimension: args?.dimension
      })
    case 'chunkStats':
      return api.chunkStats(ref)
    case 'tableMarkdown':
      return api.tableMarkdown(ref)
    case 'listTables':
      return api.listTables(ref)
    case 'describeTable':
      return api.describeTable({
        ...ref,
        tableId: args?.tableId ?? 'statement:income_statement',
        sampleRows: args?.sampleRows
      })
    case 'fetchTable':
      return api.fetchTable({ ...ref, tableId: args?.tableId ?? 'statement:income_statement' })
    case 'context':
      return api.context(ref)
    case 'search':
      return api.search({
        query: args?.query ?? '',
        forms: args?.forms,
        limit: args?.limit
      })
    default: {
      // Exhaustiveness guard: a new EdgarLiveApi method forces a compile error here.
      const _exhaustive: never = input.method
      return Promise.reject(new Error(`Unknown live method: ${String(_exhaustive)}`))
    }
  }
}

/**
 * A per-card mutation that runs one live capability. Each card owns its own
 * instance (so pending/error/data are scoped to that card).
 */
export function useRunCapability(): UseMutationResult<LiveResult, Error, RunCapabilityInput> {
  return useMutation({
    mutationFn: runLiveCapability
  })
}
