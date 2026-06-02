// The sidecar status strip near the top of the page. Shows a color-coded state
// badge, a "Start sidecar" button when not ready, and the edgartools version
// once the sidecar reports ready. Owns its start mutation; the status query is
// passed in from index.tsx. (A page-local copy of the EdgarTools strip so the
// Retrieval Lab does not import across pages.)

import { Badge, Button, Card, Code, Flex, Spinner, Text } from '@radix-ui/themes'
import { PlayIcon } from '@radix-ui/react-icons'
import type { SidecarState, SidecarStatus } from '@shared/ipc'
import { useStartSidecar } from './hooks'

const BADGE: Record<SidecarState, { color: 'gray' | 'amber' | 'green' | 'red'; label: string }> = {
  stopped: { color: 'gray', label: 'Stopped' },
  starting: { color: 'amber', label: 'Starting' },
  ready: { color: 'green', label: 'Ready' },
  error: { color: 'red', label: 'Error' }
}

export interface SidecarStatusStripProps {
  status: SidecarStatus | undefined
  isLoading: boolean
}

export function SidecarStatusStrip({
  status,
  isLoading
}: SidecarStatusStripProps): React.JSX.Element {
  const startSidecar = useStartSidecar()

  const state: SidecarState = status?.state ?? 'stopped'
  const badge = BADGE[state]
  const isReady = state === 'ready'
  const isStarting = state === 'starting' || startSidecar.isPending

  return (
    <Card size="2">
      <Flex align="center" justify="between" gap="3" wrap="wrap">
        <Flex align="center" gap="3" wrap="wrap">
          <Text size="2" weight="medium">
            Python sidecar
          </Text>
          <Badge color={badge.color} variant="soft">
            {isStarting && state !== 'ready' ? (
              <Flex align="center" gap="1">
                <Spinner size="1" /> {BADGE.starting.label}
              </Flex>
            ) : (
              badge.label
            )}
          </Badge>
          {isLoading && !status ? (
            <Text size="1" color="gray">
              checking…
            </Text>
          ) : null}
          {isReady && status?.edgartoolsVersion ? (
            <Text size="1" color="gray">
              edgartools{' '}
              <Code size="1" variant="ghost">
                {status.edgartoolsVersion}
              </Code>
              {status.edgarIdentity ? <> · {status.edgarIdentity}</> : null}
            </Text>
          ) : null}
          {state === 'error' && status?.error ? (
            <Text size="1" color="red">
              {status.error}
            </Text>
          ) : null}
        </Flex>

        {!isReady ? (
          <Button
            size="2"
            variant="solid"
            onClick={() => startSidecar.mutate()}
            disabled={isStarting}
          >
            {isStarting ? <Spinner size="1" /> : <PlayIcon />} Start sidecar
          </Button>
        ) : null}
      </Flex>

      {startSidecar.isError ? (
        <Text size="1" color="red" mt="2" style={{ display: 'block' }}>
          {startSidecar.error.message}
        </Text>
      ) : null}
    </Card>
  )
}
