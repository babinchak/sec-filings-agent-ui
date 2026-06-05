import { sidecarPost } from './sidecar'
import type { AgentAskRequest, AgentEnvStatus, AgentRunResult } from '../../shared/ipc'

// Thin proxy to the sidecar's e2e finance agent loop (an Anthropic tool-use loop
// running INSIDE the sidecar). Renderer -> IPC -> main -> loopback HTTP
// (token-guarded). Each method maps 1:1 to `POST /agent/<method>`; the args
// object is the JSON body.

export function status(): Promise<AgentEnvStatus> {
  return sidecarPost<AgentEnvStatus>('/agent/status', {})
}

export function ask(req: AgentAskRequest): Promise<AgentRunResult> {
  // The loop can run for tens of seconds (up to maxRounds tool-use rounds); cap
  // it so a hung Anthropic call can't spin the UI forever — the timeout rejects
  // with a clear Error the Agent page surfaces in its error Callout.
  return sidecarPost<AgentRunResult>('/agent/ask', req, { timeoutMs: 240_000 })
}
