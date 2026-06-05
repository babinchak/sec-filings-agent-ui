// The call-history rail: the last N invocations this session, newest first. Each
// entry shows the tool, an ok/error badge, and latency; clicking it restores the
// tool + the exact args so a call can be tweaked and re-run. A debugging aid for
// building/tuning the agent's tool traces.

import { Badge, Box, Button, Card, Flex, Text } from '@radix-ui/themes'
import { CheckCircledIcon, CrossCircledIcon } from '@radix-ui/react-icons'
import type { CallRecord } from './types'

export interface CallHistoryProps {
  records: CallRecord[]
  onRestore: (record: CallRecord) => void
  onClear: () => void
}

export function CallHistory({ records, onRestore, onClear }: CallHistoryProps): React.JSX.Element {
  if (records.length === 0) {
    return (
      <Text size="1" color="gray">
        No calls yet. Run a tool and it shows up here.
      </Text>
    )
  }

  return (
    <Flex direction="column" gap="2">
      <Flex justify="between" align="center">
        <Text size="1" color="gray" weight="medium">
          {records.length} call{records.length === 1 ? '' : 's'}
        </Text>
        <Button variant="ghost" size="1" color="gray" onClick={onClear}>
          Clear
        </Button>
      </Flex>
      {records.map((r) => (
        <Box key={r.id} asChild>
          <button type="button" className="tb-history" onClick={() => onRestore(r)}>
            <Card size="1" variant="surface">
              <Flex align="center" justify="between" gap="2">
                <Flex align="center" gap="2" style={{ minWidth: 0 }}>
                  {r.ok ? (
                    <CheckCircledIcon color="var(--green-11)" />
                  ) : (
                    <CrossCircledIcon color="var(--tomato-11)" />
                  )}
                  <Text size="1" weight="medium" truncate>
                    {r.toolName}
                  </Text>
                  <Badge size="1" variant="soft" color="gray">
                    {r.ns}
                  </Badge>
                </Flex>
                <Text size="1" color="gray">
                  {Math.round(r.ms)} ms
                </Text>
              </Flex>
              {!r.ok && r.error ? (
                <Text size="1" color="tomato" mt="1" truncate style={{ display: 'block' }}>
                  {r.error}
                </Text>
              ) : null}
            </Card>
          </button>
        </Box>
      ))}
    </Flex>
  )
}
