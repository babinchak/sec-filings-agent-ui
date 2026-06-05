// Dispatches a tool result to the right renderer. edgarLive DTOs reuse the
// EDGAR Tools page's typed LiveResultView (keyed by method); compute.evaluate
// reuses the Workbench ComputeResultView; everything else falls back to JSON.
// For the bespoke renderers we also expose a "Raw JSON" tab, so the wire shape
// the agent actually receives is always one click away.

import { Tabs } from '@radix-ui/themes'
import type { ComputeResult } from '@shared/ipc'
import { LiveResultView } from '../EdgarTools/LiveResult'
import type { LiveResult } from '../EdgarTools/hooks'
import { ComputeResultView } from '../Workbench/ComputeResultView'
import { JsonView } from './JsonView'
import type { ResultRender } from './types'

export interface ResultViewProps {
  render: ResultRender
  result: unknown
}

export function ResultView({ render, result }: ResultViewProps): React.JSX.Element {
  // 'json' tools have no bespoke renderer — show JSON directly, no tabs.
  if (render.kind === 'json') {
    return <JsonView value={result} />
  }

  const rendered =
    render.kind === 'live' ? (
      <LiveResultView method={render.method} result={result as LiveResult} />
    ) : (
      <ComputeResultView result={result as ComputeResult} />
    )

  return (
    <Tabs.Root defaultValue="rendered">
      <Tabs.List size="1">
        <Tabs.Trigger value="rendered">Rendered</Tabs.Trigger>
        <Tabs.Trigger value="json">Raw JSON</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="rendered" style={{ paddingTop: 'var(--space-3)' }}>
        {rendered}
      </Tabs.Content>
      <Tabs.Content value="json" style={{ paddingTop: 'var(--space-3)' }}>
        <JsonView value={result} />
      </Tabs.Content>
    </Tabs.Root>
  )
}
