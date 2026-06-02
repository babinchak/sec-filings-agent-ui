import { useState } from 'react'
import {
  Badge,
  Box,
  Button,
  Card,
  Code,
  Flex,
  Heading,
  Separator,
  Spinner,
  Text,
  TextField,
  Tooltip
} from '@radix-ui/themes'
import { PlayIcon } from '@radix-ui/react-icons'
import type { FilingRef } from '@shared/ipc'
import type { Capability } from './catalog'
import { CodeBlock, OutputBlock } from './CodeBlock'
import { useRunCapability } from './hooks'
import { LiveResultBlock } from './LiveResult'

export interface CapabilityCardProps {
  capability: Capability
  filingRef: FilingRef
  sidecarReady: boolean
}

export function CapabilityCard({
  capability,
  filingRef,
  sidecarReady
}: CapabilityCardProps): React.JSX.Element {
  const run = useRunCapability()

  // The grep card gets an editable query, seeded from its fixed liveArgs.
  const isGrep = capability.liveMethod === 'grep'
  const [grepQuery, setGrepQuery] = useState(capability.liveArgs?.query ?? '')

  const runLive = (): void => {
    const args = isGrep ? { ...capability.liveArgs, query: grepQuery } : capability.liveArgs
    run.mutate({ method: capability.liveMethod, ref: filingRef, args })
  }

  const runButton = (
    <Button size="2" variant="soft" onClick={runLive} disabled={!sidecarReady || run.isPending}>
      {run.isPending ? <Spinner size="1" /> : <PlayIcon />} Run live
    </Button>
  )

  return (
    <Card size="2">
      <Flex direction="column" gap="3">
        <Heading size="3">{capability.title}</Heading>
        <Text size="2" color="gray">
          {capability.description}
        </Text>

        <CodeBlock code={capability.codeExample} />
        <OutputBlock output={capability.sampleOutput} />

        {isGrep ? (
          <Box>
            <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
              grep query
            </Text>
            <TextField.Root
              size="2"
              value={grepQuery}
              spellCheck={false}
              placeholder="phrase to search within the filing"
              onChange={(e) => setGrepQuery(e.target.value)}
              style={{ maxWidth: 460 }}
            />
          </Box>
        ) : null}

        <Flex align="center" justify="between" gap="3" wrap="wrap">
          <Flex align="center" gap="2" wrap="wrap">
            <Badge color="gray" variant="soft">
              sidecar
            </Badge>
            <Code size="1" variant="ghost" color="gray">
              {capability.sidecarEndpoint}
            </Code>
          </Flex>
          {sidecarReady ? (
            runButton
          ) : (
            <Tooltip content="start the Python sidecar to run this live">
              <span tabIndex={0} style={{ display: 'inline-flex' }}>
                {runButton}
              </span>
            </Tooltip>
          )}
        </Flex>

        {run.isError ? (
          <Text size="2" color="red">
            {run.error.message}
          </Text>
        ) : null}

        {run.data !== undefined ? (
          <>
            <Separator size="4" />
            <LiveResultBlock method={capability.liveMethod} result={run.data} />
          </>
        ) : null}
      </Flex>
    </Card>
  )
}
