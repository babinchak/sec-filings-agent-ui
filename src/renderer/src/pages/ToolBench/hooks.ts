// React Query hooks for the Tool Bench. The run mutation is GENERIC over the
// registry: it just invokes the selected ToolDef's typed `run` closure, so every
// tool flows through the same renderer -> window.api -> IPC -> main path. The
// table-catalog loader backs the `tableId` field's live picker (list_tables
// against the shared filing target — the chaining the fixed EDGAR Tools cards
// cannot do). Sidecar lifecycle hooks are reused from the EDGAR Tools page.

import { useMutation, type UseMutationResult } from '@tanstack/react-query'
import type { FilingRef, LiveTableDescriptor } from '@shared/ipc'
import type { ToolArgs, ToolDef } from './types'

export { useSidecarStatus } from '../EdgarTools/hooks'

/** Input for one tool run: the selected tool + its collected (already-merged) args. */
export interface RunToolInput {
  tool: ToolDef
  args: ToolArgs
}

/**
 * Run one tool. The mutation is intentionally untyped in its result (`unknown`)
 * because it spans every namespace; the ResultView re-narrows by the tool's
 * declared `result` kind. Each ToolDef.run is itself fully typed at its call site.
 */
export function useRunTool(): UseMutationResult<unknown, Error, RunToolInput> {
  return useMutation({
    mutationFn: ({ tool, args }: RunToolInput) => tool.run(args)
  })
}

/**
 * Load the table catalog for a filing on demand, to populate the `tableId`
 * picker. A mutation (not a query) so it fires only when the user asks, against
 * the current shared target.
 */
export function useLoadTables(): UseMutationResult<LiveTableDescriptor[], Error, FilingRef> {
  return useMutation({
    mutationFn: async (ref: FilingRef) => {
      const catalog = await window.api.edgarLive.listTables(ref)
      return catalog.tables
    }
  })
}
