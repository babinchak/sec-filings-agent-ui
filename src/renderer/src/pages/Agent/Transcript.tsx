// The full inspectable transcript of one agent run. Layout, top to bottom:
//   1. the final AnswerCard (prominent) when the loop actually answered;
//   2. a "Reasoning trace" of the interleaved steps in order — assistant
//      messages as muted pre-wrap Text, tool calls as ToolStepCard;
//   3. a compact run footer: stop reason, rounds/maxRounds, token usage,
//      elapsed time, and the filings touched as citation chips.
// Pure presentation — the run is produced by the mutation in index.tsx.

import { Badge, Box, Callout, Card, Code, Flex, Heading, Separator, Text } from '@radix-ui/themes'
import { CheckCircledIcon, CrossCircledIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import type { AgentRunResult, AgentStopReason } from '@shared/ipc'
import { AnswerCard } from './AnswerCard'
import { Markdown } from './Markdown'
import { ToolStepCard } from './ToolStepCard'

const STOP: Record<AgentStopReason, { color: 'green' | 'amber' | 'red'; label: string }> = {
  answered: { color: 'green', label: 'answered' },
  max_steps: { color: 'amber', label: 'hit round cap' },
  error: { color: 'red', label: 'error' }
}

export function Transcript({ run }: { run: AgentRunResult }): React.JSX.Element {
  const answered = run.stopReason === 'answered'
  const stop = STOP[run.stopReason]

  return (
    <Flex direction="column" gap="4">
      {answered ? <AnswerCard answer={run.answer} filings={run.filings} /> : null}

      {run.stopReason === 'error' && run.error ? (
        <Callout.Root color="red" variant="soft">
          <Callout.Icon>
            <CrossCircledIcon />
          </Callout.Icon>
          <Callout.Text>The agent run errored: {run.error}</Callout.Text>
        </Callout.Root>
      ) : null}

      {run.stopReason === 'max_steps' ? (
        <Callout.Root color="amber" variant="soft">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>
            The agent stopped after hitting its round cap ({run.maxRounds}) without producing a
            final answer. The reasoning trace below shows how far it got.
          </Callout.Text>
        </Callout.Root>
      ) : null}

      <Box>
        <Heading size="3" mb="2">
          Reasoning trace
        </Heading>
        {run.steps.length === 0 ? (
          <Text size="2" color="gray">
            The agent produced no steps.
          </Text>
        ) : (
          <Flex direction="column" gap="3">
            {run.steps.map((step, i) =>
              step.kind === 'message' ? (
                <Markdown key={`m-${i}`} className="agent-md--muted">
                  {step.text}
                </Markdown>
              ) : (
                <ToolStepCard key={step.callId} step={step} />
              )
            )}
          </Flex>
        )}
      </Box>

      <Separator size="4" />

      <RunFooter run={run} stop={stop} />
    </Flex>
  )
}

function RunFooter({
  run,
  stop
}: {
  run: AgentRunResult
  stop: { color: 'green' | 'amber' | 'red'; label: string }
}): React.JSX.Element {
  return (
    <Card size="1" variant="surface">
      <Flex direction="column" gap="2">
        <Flex align="center" gap="3" wrap="wrap">
          <Badge color={stop.color} variant="soft">
            {stop.color === 'green' ? (
              <CheckCircledIcon />
            ) : stop.color === 'red' ? (
              <CrossCircledIcon />
            ) : (
              <ExclamationTriangleIcon />
            )}{' '}
            {stop.label}
          </Badge>
          <Text size="1" color="gray">
            rounds{' '}
            <Code size="1" variant="ghost">
              {run.rounds}/{run.maxRounds}
            </Code>
          </Text>
          <Text size="1" color="gray">
            tokens{' '}
            <Code size="1" variant="ghost">
              {run.usage.inputTokens.toLocaleString()} in ·{' '}
              {run.usage.outputTokens.toLocaleString()} out
            </Code>
          </Text>
          <Text size="1" color="gray">
            elapsed{' '}
            <Code size="1" variant="ghost">
              {(run.elapsedMs / 1000).toFixed(1)} s
            </Code>
          </Text>
          <Text size="1" color="gray">
            model{' '}
            <Code size="1" variant="ghost">
              {run.model}
            </Code>
          </Text>
        </Flex>

        {run.filings.length > 0 ? (
          <Flex gap="2" wrap="wrap" align="center">
            <Text size="1" color="gray" weight="medium">
              Filings touched
            </Text>
            {run.filings.map((f) => (
              <Badge key={f.accessionNo} color="gray" variant="soft" size="1">
                {f.company} · {f.form}
                {f.periodOfReport ? ` · ${f.periodOfReport}` : ''}
              </Badge>
            ))}
          </Flex>
        ) : null}
      </Flex>
    </Card>
  )
}
