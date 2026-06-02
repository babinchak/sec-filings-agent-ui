import { Badge, Button, Card, Code, Flex, Heading, Text, Tooltip } from '@radix-ui/themes'
import { PlayIcon } from '@radix-ui/react-icons'
import type { Capability } from './catalog'
import { CodeBlock, OutputBlock } from './CodeBlock'

export function CapabilityCard({ capability }: { capability: Capability }): React.JSX.Element {
  return (
    <Card size="2">
      <Flex direction="column" gap="3">
        <Heading size="3">{capability.title}</Heading>
        <Text size="2" color="gray">
          {capability.description}
        </Text>

        <CodeBlock code={capability.codeExample} />
        <OutputBlock output={capability.sampleOutput} />

        <Flex align="center" justify="between" gap="3" wrap="wrap">
          <Flex align="center" gap="2" wrap="wrap">
            <Badge color="gray" variant="soft">
              sidecar
            </Badge>
            <Code size="1" variant="ghost" color="gray">
              {capability.sidecarEndpoint}
            </Code>
          </Flex>
          <Tooltip content="needs Python sidecar (coming)">
            <span tabIndex={0} style={{ display: 'inline-flex' }}>
              <Button size="2" variant="soft" disabled style={{ pointerEvents: 'none' }}>
                <PlayIcon /> Run live
              </Button>
            </span>
          </Tooltip>
        </Flex>
      </Flex>
    </Card>
  )
}
