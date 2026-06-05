// Tool Bench — the agent's-eye console. Every tool the agent can call, invokable
// by hand with arbitrary arguments: pick a tool (left), fill its form (center),
// run it, and read the result rendered + as raw JSON. Filing-ref tools share one
// lifted target (ticker autocomplete + year + form); the tableId field loads the
// live catalog so the list -> describe -> fetch ladder chains end to end. The
// call-history rail (right) restores any prior call for tweak-and-rerun.
//
// This is the doing counterpart to the EDGAR Tools teaching page: free-form args
// instead of fixed per-card ones, and the full tool surface (compute / retrieval
// / direct EDGAR) instead of just edgarLive.

import { useState } from 'react'
import { Badge, Box, Callout, Flex, Heading, Separator, Text } from '@radix-ui/themes'
import { InfoCircledIcon } from '@radix-ui/react-icons'
import { SidecarStatusStrip } from '../EdgarTools/SidecarStatusStrip'
import { SharedTarget } from './SharedTarget'
import { ToolList } from './ToolList'
import { ToolRunner, type SharedTargetValue } from './ToolRunner'
import { CallHistory } from './CallHistory'
import { TOOLS } from './registry'
import { useSidecarStatus } from './hooks'
import type { CallRecord, ToolArgs, ToolDef } from './types'
import './tool-bench.css'

const DEFAULT_TOOL_ID = 'edgarLive.listTables'
const HISTORY_CAP = 25

export default function ToolBench(): React.JSX.Element {
  const [target, setTarget] = useState<SharedTargetValue>({
    ticker: 'AXP',
    fiscalYear: 2022,
    form: '10-K'
  })
  const [selectedId, setSelectedId] = useState(DEFAULT_TOOL_ID)
  const [restoreArgs, setRestoreArgs] = useState<ToolArgs | undefined>(undefined)
  const [nonce, setNonce] = useState(0)
  const [history, setHistory] = useState<CallRecord[]>([])

  const status = useSidecarStatus()
  const sidecarReady = status.data?.state === 'ready'

  const selectedTool: ToolDef = TOOLS.find((t) => t.id === selectedId) ?? TOOLS[0]

  const selectTool = (tool: ToolDef): void => {
    setSelectedId(tool.id)
    setRestoreArgs(undefined)
    setNonce((n) => n + 1)
  }

  const onRan = (record: Omit<CallRecord, 'id'>): void => {
    // Mint the id inside the updater so it never reads a stale closure value
    // (no duplicate ids even if two runs ever resolve between renders).
    setHistory((prev) => {
      const id = (prev[0]?.id ?? 0) + 1
      return [{ ...record, id }, ...prev].slice(0, HISTORY_CAP)
    })
  }

  const restoreCall = (record: CallRecord): void => {
    const tool = TOOLS.find((t) => t.id === record.toolId)
    if (!tool) return
    // Restore the shared target from the recorded args when present.
    const a = record.args
    if (typeof a.ticker === 'string' && a.ticker.trim() !== '') {
      setTarget({
        ticker: String(a.ticker),
        fiscalYear: typeof a.fiscalYear === 'number' ? a.fiscalYear : target.fiscalYear,
        form: typeof a.form === 'string' ? a.form : target.form
      })
    }
    setSelectedId(tool.id)
    setRestoreArgs(record.args)
    setNonce((n) => n + 1)
  }

  return (
    <Flex direction="column" gap="5" style={{ maxWidth: 1280 }}>
      <Box>
        <Flex align="center" gap="3" wrap="wrap" mb="2">
          <Heading size="6">Tool Bench</Heading>
          <Badge color="indigo" variant="soft">
            agent tools
          </Badge>
        </Flex>
        <Text color="gray" size="2">
          Invoke any tool the agent has access to with your own arguments — the agent&apos;s-eye
          view of the tool surface. Pick a tool, fill its form, and read the result rendered or as
          raw JSON. Filing-ref tools share the target below; the table-id field loads the live
          catalog so list → describe → fetch chains end to end.
        </Text>
      </Box>

      <SidecarStatusStrip status={status.data} isLoading={status.isLoading} />

      <SharedTarget
        ticker={target.ticker}
        fiscalYear={target.fiscalYear}
        form={target.form}
        onTickerChange={(ticker) => setTarget((t) => ({ ...t, ticker }))}
        onFiscalYearChange={(fiscalYear) => setTarget((t) => ({ ...t, fiscalYear }))}
        onFormChange={(form) => setTarget((t) => ({ ...t, form }))}
      />

      {!sidecarReady ? (
        <Callout.Root color="blue" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            Sidecar tools (EDGAR Live, Compute, Retrieval) need the Python sidecar running — start
            it above. Direct EDGAR tools work without it.
          </Callout.Text>
        </Callout.Root>
      ) : null}

      <Separator size="4" />

      <Flex gap="5" align="start">
        <ToolList selectedId={selectedTool.id} onSelect={selectTool} sidecarReady={sidecarReady} />

        <ToolRunner
          key={`${selectedTool.id}#${nonce}`}
          tool={selectedTool}
          target={target}
          sidecarReady={sidecarReady}
          initialArgs={restoreArgs}
          onRan={onRan}
        />

        <Box style={{ width: 240, flexShrink: 0 }}>
          <Text size="2" weight="medium" mb="2" style={{ display: 'block' }}>
            Call history
          </Text>
          <CallHistory records={history} onRestore={restoreCall} onClear={() => setHistory([])} />
        </Box>
      </Flex>
    </Flex>
  )
}
