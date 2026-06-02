import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'
import type { CuratedDetail, FinanceBenchRecord, FinanceBenchSource } from '@shared/ipc'

export function useFinanceBenchList(): UseQueryResult<FinanceBenchRecord[]> {
  return useQuery({
    queryKey: ['fb', 'list'],
    queryFn: () => window.api.financebench.list()
  })
}

export function useCuratedIds(): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['fb', 'curatedIds'],
    queryFn: () => window.api.financebench.curatedIds()
  })
}

export function useFinanceBenchSource(): UseQueryResult<FinanceBenchSource> {
  return useQuery({
    queryKey: ['fb', 'source'],
    queryFn: () => window.api.financebench.source()
  })
}

/**
 * Curated detail for one question, joined from the engine's starter set by id.
 * Only fires when `enabled` and `id` is non-null (i.e. an in-corpus row is open).
 */
export function useCuratedDetail(
  id: string | null,
  enabled: boolean
): UseQueryResult<CuratedDetail | null> {
  return useQuery({
    queryKey: ['fb', 'curatedDetail', id],
    queryFn: () => window.api.financebench.curatedDetail(id as string),
    enabled: enabled && id !== null
  })
}

export function useRefreshFinanceBench(): UseMutationResult<FinanceBenchRecord[], Error, void> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => window.api.financebench.list({ refresh: true }),
    onSuccess: (data) => {
      qc.setQueryData(['fb', 'list'], data)
      qc.invalidateQueries({ queryKey: ['fb', 'source'] })
    }
  })
}
