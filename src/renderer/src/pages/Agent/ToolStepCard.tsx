// One tool invocation in the agent's reasoning trace. A card showing the
// ok/error icon, the tool name as a badge, the args rendered as compact inline
// JSON, the one-line outcome summary, and a collapsible "raw result" that reuses
// the Tool Bench JsonView so the exact JSON the model saw is one click away.
// Errors tint the card red and surface the error message.

import { Badge, Card, Code, Flex, Text } from '@radix-ui/themes'
import { CheckCircledIcon, CrossCircledIcon } from '@radix-ui/react-icons'
import type { AgentToolStep } from '@shared/ipc'
import { JsonView } from '../ToolBench/JsonView'

// Keep each tool step a compact, scannable header row — the model controls the
// args (a long compute `bindings` or search `query` could be huge), so cap the
// inline preview; the full args are implicit in the raw result one click away.
const ARGS_MAX_CHARS = 200

function stringifyArgs(args: Record<string, unknown>): string {
  try {
    return JSON.stringify(args)
  } catch {
    return String(args)
  }
}

export function ToolStepCard({ step }: { step: AgentToolStep }): React.JSX.Element {
  const fullArgs = stringifyArgs(step.args)
  const argsText =
    fullArgs.length > ARGS_MAX_CHARS ? `${fullArgs.slice(0, ARGS_MAX_CHARS)}…` : fullArgs
  const hasArgs = Object.keys(step.args).length > 0

  return (
    <Card
      size="1"
      variant="surface"
      className={`agent-tool-step${step.ok ? '' : ' agent-tool-step--error'}`}
    >
      <Flex direction="column" gap="2">
        <Flex align="center" gap="2" wrap="wrap">
          {step.ok ? (
            <CheckCircledIcon color="var(--grass-9)" />
          ) : (
            <CrossCircledIcon color="var(--red-9)" />
          )}
          <Badge color={step.ok ? 'indigo' : 'red'} variant="soft">
            {step.tool}
          </Badge>
          {hasArgs ? <code className="agent-args">{argsText}</code> : null}
          <Text size="1" color="gray" ml="auto">
            {step.durationMs} ms
          </Text>
        </Flex>

        <Text size="2" color={step.ok ? undefined : 'red'} className="agent-pre">
          {step.summary}
        </Text>

        {!step.ok && step.error ? (
          <Text size="1" color="red" className="agent-pre">
            <Code size="1" color="red" variant="ghost">
              {step.error}
            </Code>
          </Text>
        ) : null}

        {step.result != null ? (
          <details>
            <summary className="agent-raw-toggle">Raw result</summary>
            <div style={{ marginTop: 'var(--space-2)' }}>
              <JsonView value={step.result} />
            </div>
          </details>
        ) : null}
      </Flex>
    </Card>
  )
}
