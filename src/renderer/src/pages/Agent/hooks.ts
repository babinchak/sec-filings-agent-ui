// React Query hooks for the Agent page. All sidecar traffic goes
// renderer -> window.api (preload) -> IPC -> main -> loopback HTTP. These hooks
// own the agent env status query (gated on sidecar readiness, mirroring the
// Retrieval Lab) and the ask-the-agent mutation — each strongly typed to the
// AgentApi DTOs in @shared/ipc. The sidecar lifecycle hooks are reused from the
// EDGAR Tools page.

import { useEffect } from 'react'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'
import type { AgentAskRequest, AgentEnvStatus, AgentRunResult } from '@shared/ipc'

export { useSidecarStatus } from '../EdgarTools/hooks'

const AGENT_STATUS_KEY = ['agent', 'status'] as const

/**
 * The agent environment snapshot: the default model + max rounds, whether the
 * Anthropic key (gates the whole loop) and the Voyage key (gates the prose
 * search tool) are set, and the curated tool catalog. Only fetched once the
 * sidecar is ready (gated by `enabled`), mirroring how Retrieval gates its
 * status query.
 */
export function useAgentStatus(enabled: boolean): UseQueryResult<AgentEnvStatus> {
  return useQuery({
    queryKey: AGENT_STATUS_KEY,
    queryFn: () => window.api.agent.status(),
    enabled
  })
}

/**
 * Re-fetch the agent env status whenever the sidecar (re)enters 'ready'. The key
 * gate tells the user to add ANTHROPIC_API_KEY and restart the sidecar; because
 * the key is threaded into the sidecar at spawn time, that restart is what makes
 * it take effect — so invalidate the cached {anthropicKeySet:false} on the ready
 * transition rather than waiting for a window refocus to clear the gate.
 */
export function useRefetchAgentStatusOnReady(sidecarReady: boolean): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (sidecarReady) queryClient.invalidateQueries({ queryKey: AGENT_STATUS_KEY })
  }, [sidecarReady, queryClient])
}

/**
 * Run the e2e finance agent loop over one question. A mutation (not a query) so
 * it fires only when the user asks; the full inspectable transcript comes back
 * as the AgentRunResult.
 */
export function useAskAgent(): UseMutationResult<AgentRunResult, Error, AgentAskRequest> {
  return useMutation({
    mutationFn: (req: AgentAskRequest) => window.api.agent.ask(req)
  })
}
