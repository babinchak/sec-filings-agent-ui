import { sidecarPost } from './sidecar'
import type {
  FilingRef,
  RetrievalBuildResult,
  RetrievalChunk,
  RetrievalEnvStatus,
  RetrievalIndexInfo,
  RetrievalJudgeRequest,
  RetrievalJudgment,
  RetrievalQueryEmbedding,
  RetrievalQueryMode,
  RetrievalSearchResult,
  RetrievalTransform
} from '../../shared/ipc'

// Thin proxy to the sidecar's own hybrid retrieval stack (engine is reference
// only). Renderer -> IPC -> main -> loopback HTTP (token-guarded). Each method
// maps 1:1 to `POST /retrieval/<method>`; the args object is the JSON body.

export function status(): Promise<RetrievalEnvStatus> {
  return sidecarPost<RetrievalEnvStatus>('/retrieval/status', {})
}

export function listIndexes(): Promise<RetrievalIndexInfo[]> {
  return sidecarPost<RetrievalIndexInfo[]>('/retrieval/listIndexes', {})
}

export function buildIndex(ref: FilingRef & { rebuild?: boolean }): Promise<RetrievalBuildResult> {
  return sidecarPost<RetrievalBuildResult>('/retrieval/buildIndex', ref)
}

export function deleteIndex(ref: FilingRef): Promise<{ deleted: boolean }> {
  return sidecarPost<{ deleted: boolean }>('/retrieval/deleteIndex', ref)
}

export function search(
  req: FilingRef & {
    query: string
    topK?: number
    candidateK?: number
    rrfK?: number
    denseWeight?: number
    lexicalWeight?: number
    queryMode?: RetrievalQueryMode
    rerank?: boolean
    rerankModel?: string
  }
): Promise<RetrievalSearchResult> {
  return sidecarPost<RetrievalSearchResult>('/retrieval/search', req)
}

export function chunks(
  ref: FilingRef & { item?: string; limit?: number; offset?: number }
): Promise<{ total: number; chunks: RetrievalChunk[] }> {
  return sidecarPost<{ total: number; chunks: RetrievalChunk[] }>('/retrieval/chunks', ref)
}

export function embedQuery(input: { query: string }): Promise<RetrievalQueryEmbedding> {
  return sidecarPost<RetrievalQueryEmbedding>('/retrieval/embedQuery', input)
}

export function transformQuery(input: {
  query: string
  mode: 'rewrite' | 'hyde'
}): Promise<RetrievalTransform> {
  return sidecarPost<RetrievalTransform>('/retrieval/transformQuery', input)
}

export function judge(req: RetrievalJudgeRequest): Promise<RetrievalJudgment> {
  return sidecarPost<RetrievalJudgment>('/retrieval/judge', req)
}
