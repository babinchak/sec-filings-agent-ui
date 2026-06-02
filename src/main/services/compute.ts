import { sidecarPost } from './sidecar'
import type { ComputeFunctionDoc, ComputeResult } from '../../shared/ipc'

// Thin proxy to the sidecar's deterministic expression evaluator. Renderer ->
// IPC -> main -> loopback HTTP (token-guarded). Each method maps 1:1 to
// `POST /compute/<method>`; the args object is the JSON body.

export function evaluate(input: {
  expression: string
  bindings?: Record<string, number>
}): Promise<ComputeResult> {
  return sidecarPost<ComputeResult>('/compute/evaluate', input)
}

export function functions(): Promise<ComputeFunctionDoc[]> {
  return sidecarPost<ComputeFunctionDoc[]>('/compute/functions', {})
}
