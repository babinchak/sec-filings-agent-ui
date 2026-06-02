// React Query hooks for the Retrieval Lab. All sidecar traffic goes
// renderer -> window.api (preload) -> IPC -> main -> loopback HTTP. These hooks
// own the sidecar lifecycle status, the retrieval env/index inventory query,
// and the build / delete / search / embed mutations — each strongly typed to
// the RetrievalApi DTOs in @shared/ipc.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'
import type {
  FilingRef,
  RetrievalBuildResult,
  RetrievalEnvStatus,
  RetrievalJudgment,
  RetrievalQueryEmbedding,
  RetrievalQueryMode,
  RetrievalSearchResult,
  RetrievalTransform,
  SidecarStatus
} from '@shared/ipc'

const SIDECAR_STATUS_KEY = ['retrieval', 'sidecar', 'status'] as const
const RETRIEVAL_STATUS_KEY = ['retrieval', 'status'] as const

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
 * The retrieval environment snapshot: embed model/dim, index dir, whether the
 * Voyage key is set, and the inventory of already-built indexes. Only fetched
 * once the sidecar is ready (gated by `enabled`).
 */
export function useRetrievalStatus(enabled: boolean): UseQueryResult<RetrievalEnvStatus> {
  return useQuery({
    queryKey: RETRIEVAL_STATUS_KEY,
    queryFn: () => window.api.retrieval.status(),
    enabled
  })
}

/** Build / rebuild a per-filing index, then refresh the env/index inventory. */
export function useBuildIndex(): UseMutationResult<
  RetrievalBuildResult,
  Error,
  FilingRef & { rebuild?: boolean }
> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: FilingRef & { rebuild?: boolean }) =>
      window.api.retrieval.buildIndex(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: RETRIEVAL_STATUS_KEY })
  })
}

/** Delete a persisted index, then refresh the env/index inventory. */
export function useDeleteIndex(): UseMutationResult<{ deleted: boolean }, Error, FilingRef> {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (ref: FilingRef) => window.api.retrieval.deleteIndex(ref),
    onSuccess: () => qc.invalidateQueries({ queryKey: RETRIEVAL_STATUS_KEY })
  })
}

/** The tunable fusion knobs that make retrieval ablatable. */
export interface SearchKnobs {
  topK: number
  candidateK: number
  rrfK: number
  denseWeight: number
  lexicalWeight: number
}

/** Contract defaults for the fusion knobs (see RetrievalApi.search optionals). */
export const DEFAULT_KNOBS: SearchKnobs = {
  topK: 8,
  candidateK: 30,
  rrfK: 60,
  denseWeight: 1,
  lexicalWeight: 1
}

/**
 * The query-time stages layered on top of the fusion knobs: how the raw query is
 * transformed before retrieval (raw / rewrite / HyDE) and whether a Voyage rerank
 * pass reorders the fused candidates. Kept separate from SearchKnobs so the
 * "reset knobs" affordance only touches the fusion numbers.
 */
export interface SearchStages {
  queryMode: RetrievalQueryMode
  rerank: boolean
}

/** Contract defaults for the query-time stages (see RetrievalApi.search optionals). */
export const DEFAULT_STAGES: SearchStages = {
  queryMode: 'raw',
  rerank: false
}

export interface SearchInput {
  ref: FilingRef
  query: string
  knobs: SearchKnobs
  stages: SearchStages
}

/** Run a hybrid search over a built index with the supplied knobs + query-time stages. */
export function useSearch(): UseMutationResult<RetrievalSearchResult, Error, SearchInput> {
  return useMutation({
    mutationFn: ({ ref, query, knobs, stages }: SearchInput) =>
      window.api.retrieval.search({
        ...ref,
        query,
        topK: knobs.topK,
        candidateK: knobs.candidateK,
        rrfK: knobs.rrfK,
        denseWeight: knobs.denseWeight,
        lexicalWeight: knobs.lexicalWeight,
        queryMode: stages.queryMode,
        rerank: stages.rerank
      })
  })
}

/** Embed a query WITHOUT searching — the "inspect query embedding" action. */
export function useEmbedQuery(): UseMutationResult<RetrievalQueryEmbedding, Error, string> {
  return useMutation({
    mutationFn: (query: string) => window.api.retrieval.embedQuery({ query })
  })
}

export interface TransformQueryInput {
  query: string
  mode: 'rewrite' | 'hyde'
}

/**
 * Preview a query transform (rewrite / HyDE) WITHOUT running a full search — the
 * "Preview transform" affordance. Needs the Anthropic key; the sidecar rejects
 * with a descriptive Error when it is missing.
 */
export function useTransformQuery(): UseMutationResult<
  RetrievalTransform,
  Error,
  TransformQueryInput
> {
  return useMutation({
    mutationFn: ({ query, mode }: TransformQueryInput) =>
      window.api.retrieval.transformQuery({ query, mode })
  })
}

export interface JudgeInput {
  result: RetrievalSearchResult
  model?: string
}

/**
 * Have an LLM judge a completed search result: per-hit apparent relevance, the
 * overall answerability of the returned set, and — when a transform ran — how
 * good the rewrite / HyDE was. The request is ASSEMBLED from the search result
 * (query + transform + chunk text, with the retrieval scores deliberately
 * withheld so the verdict isn't circular). Needs the Anthropic key; the sidecar
 * rejects with a descriptive Error when it is missing.
 */
export function useJudge(): UseMutationResult<RetrievalJudgment, Error, JudgeInput> {
  return useMutation({
    mutationFn: ({ result, model }: JudgeInput) =>
      window.api.retrieval.judge({
        query: result.query,
        mode: result.transform.mode,
        rewritten: result.transform.rewritten,
        hydeDoc: result.transform.hydeDoc,
        hits: result.hits.map((h) => ({
          rank: h.rank,
          chunkId: h.chunk.chunkId,
          sectionPath: h.chunk.sectionPath,
          containsTable: h.chunk.containsTable,
          text: h.chunk.text
        })),
        model
      })
  })
}
