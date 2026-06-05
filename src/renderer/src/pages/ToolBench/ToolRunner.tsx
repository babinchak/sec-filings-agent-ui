// The runner pane: the form for the selected tool + Run + the result. Owns the
// args bag for one tool (the parent remounts this via `key` when the tool or a
// restored call changes, so state resets cleanly). On run it merges the shared
// filing target into the args (for filing-ref tools), invokes the tool's typed
// closure, times it, and reports a CallRecord up for the history rail.

import { useState } from 'react'
import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Code,
  Flex,
  Heading,
  Separator,
  Spinner,
  Text
} from '@radix-ui/themes'
import { ExclamationTriangleIcon, PlayIcon } from '@radix-ui/react-icons'
import type { FilingRef } from '@shared/ipc'
import { FieldInput } from './FieldInput'
import { ResultView } from './ResultView'
import { useRunTool } from './hooks'
import { fieldFilled, initArgs } from './registry'
import type { CallRecord, ToolArgs, ToolDef } from './types'

export interface SharedTargetValue {
  ticker: string
  fiscalYear: number
  form: string
}

export interface ToolRunnerProps {
  tool: ToolDef
  target: SharedTargetValue
  sidecarReady: boolean
  initialArgs?: ToolArgs
  onRan: (record: Omit<CallRecord, 'id'>) => void
}

export function ToolRunner({
  tool,
  target,
  sidecarReady,
  initialArgs,
  onRan
}: ToolRunnerProps): React.JSX.Element {
  const [args, setArgs] = useState<ToolArgs>(() => initialArgs ?? initArgs(tool))
  const run = useRunTool()

  const tickerSet = target.ticker.trim() !== ''
  const filingRefForFields: FilingRef | null = tickerSet
    ? {
        ticker: target.ticker.trim().toUpperCase(),
        fiscalYear: target.fiscalYear,
        form: target.form
      }
    : null

  const validTarget = !tool.usesFilingRef || (tickerSet && Number.isFinite(target.fiscalYear))
  const missing = tool.fields.filter((f) => f.required && !fieldFilled(f, args[f.name]))
  const sidecarBlocked = tool.transport === 'sidecar' && !sidecarReady
  const canRun = !sidecarBlocked && validTarget && missing.length === 0 && !run.isPending

  const setField = (name: string, value: string | boolean): void =>
    setArgs((prev) => ({ ...prev, [name]: value }))

  async function onRun(): Promise<void> {
    const merged: ToolArgs = tool.usesFilingRef
      ? {
          ...args,
          ticker: filingRefForFields?.ticker ?? target.ticker,
          fiscalYear: target.fiscalYear,
          form: target.form
        }
      : { ...args }
    const start = performance.now()
    try {
      await run.mutateAsync({ tool, args: merged })
      onRan({
        toolId: tool.id,
        toolName: tool.name,
        ns: tool.ns,
        args: merged,
        ok: true,
        ms: performance.now() - start
      })
    } catch (e) {
      onRan({
        toolId: tool.id,
        toolName: tool.name,
        ns: tool.ns,
        args: merged,
        ok: false,
        ms: performance.now() - start,
        error: e instanceof Error ? e.message : String(e)
      })
    }
  }

  return (
    <Flex direction="column" gap="3" flexGrow="1" minWidth="0">
      <Box>
        <Flex align="center" gap="2" wrap="wrap" mb="1">
          <Heading size="4">{tool.name}</Heading>
          <Code size="1" variant="soft">
            {tool.id}
          </Code>
          <Badge size="1" variant="soft" color={tool.transport === 'sidecar' ? 'indigo' : 'gray'}>
            {tool.transport === 'sidecar' ? 'sidecar' : 'direct'}
          </Badge>
          {tool.needsKeyHint ? (
            <Badge size="1" variant="soft" color="amber">
              needs {tool.needsKeyHint}
            </Badge>
          ) : null}
        </Flex>
        <Text size="2" color="gray">
          {tool.summary}
        </Text>
      </Box>

      {tool.usesFilingRef ? (
        <Text size="1" color="gray">
          Runs against{' '}
          <Text weight="medium">
            {tickerSet ? target.ticker.trim().toUpperCase() : '—'} {target.form} FY
            {target.fiscalYear}
          </Text>{' '}
          (set above).
        </Text>
      ) : null}

      {tool.fields.length > 0 ? (
        <Flex direction="column" gap="3">
          {tool.fields.map((field) => (
            <FieldInput
              key={field.name}
              field={field}
              value={args[field.name]}
              onChange={(v) => setField(field.name, v)}
              filingRef={filingRefForFields}
              sidecarReady={sidecarReady}
            />
          ))}
        </Flex>
      ) : (
        <Text size="1" color="gray">
          No arguments.
        </Text>
      )}

      <Flex align="center" gap="3" wrap="wrap">
        <Button size="2" onClick={() => void onRun()} disabled={!canRun}>
          {run.isPending ? <Spinner size="1" /> : <PlayIcon />} Run
        </Button>
        {sidecarBlocked ? (
          <Text size="1" color="amber">
            Start the Python sidecar to run this tool.
          </Text>
        ) : !validTarget ? (
          <Text size="1" color="amber">
            Set a ticker and fiscal year in the filing target above.
          </Text>
        ) : missing.length > 0 ? (
          <Text size="1" color="gray">
            Fill required field{missing.length === 1 ? '' : 's'}:{' '}
            {missing.map((f) => f.label).join(', ')}.
          </Text>
        ) : null}
      </Flex>

      {run.isError || run.isPending || run.isSuccess ? <Separator size="4" /> : null}

      {run.isPending ? (
        <Flex align="center" gap="2">
          <Spinner size="1" />
          <Text size="2" color="gray">
            Running…
          </Text>
        </Flex>
      ) : run.isError ? (
        <Callout.Root color="red" variant="soft">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>{run.error.message}</Callout.Text>
        </Callout.Root>
      ) : run.isSuccess ? (
        <Card size="2">
          <ResultView render={tool.result} result={run.data} />
        </Card>
      ) : null}
    </Flex>
  )
}
