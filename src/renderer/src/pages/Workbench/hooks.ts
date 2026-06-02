// React Query hooks for the Table Workbench. All sidecar traffic goes
// renderer -> window.api (preload) -> IPC -> main -> loopback HTTP. These hooks
// own the sidecar lifecycle status, the "load a financial statement" mutation,
// the operation-palette function catalog, and the deterministic evaluate call.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'
import type {
  ComputeFunctionDoc,
  ComputeResult,
  FilingRef,
  LiveFinancialStatement,
  SidecarStatus,
  StatementKind
} from '@shared/ipc'

const SIDECAR_STATUS_KEY = ['workbench', 'sidecar', 'status'] as const
const COMPUTE_FUNCTIONS_KEY = ['workbench', 'compute', 'functions'] as const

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

/** What the "Load statement" mutation needs: the target filing + which statement. */
export interface LoadStatementInput {
  ref: FilingRef
  statement: StatementKind
}

/** Fetch one financial statement for the target filing, projected to one period column. */
export function useLoadStatement(): UseMutationResult<
  LiveFinancialStatement,
  Error,
  LoadStatementInput
> {
  return useMutation({
    mutationFn: ({ ref, statement }: LoadStatementInput) =>
      window.api.edgarLive.financials({ ...ref, statement })
  })
}

/**
 * The built-in functions that drive the operation palette. Only fetched once the
 * sidecar is ready; cached for the session (the catalog is static per process).
 */
export function useComputeFunctions(enabled: boolean): UseQueryResult<ComputeFunctionDoc[]> {
  return useQuery({
    queryKey: COMPUTE_FUNCTIONS_KEY,
    queryFn: () => window.api.compute.functions(),
    enabled,
    staleTime: Infinity
  })
}

/** What the evaluate mutation needs: the raw expression + named numeric bindings. */
export interface EvaluateInput {
  expression: string
  bindings: Record<string, number>
}

/** Run the deterministic expression evaluator over the current cell bindings. */
export function useEvaluate(): UseMutationResult<ComputeResult, Error, EvaluateInput> {
  return useMutation({
    mutationFn: ({ expression, bindings }: EvaluateInput) =>
      window.api.compute.evaluate({ expression, bindings })
  })
}
