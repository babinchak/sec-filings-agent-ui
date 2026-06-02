// The inspectable evaluation node. A ComputeResult is rendered as: the formatted
// result up top, the named inputs it ran over, and the post-order step trace
// (each sub-expression -> the value it produced). When `result` is null the
// evaluator failed (e.g. unknown name, divide-by-zero) and `error` is surfaced.

import { Badge, Box, Callout, Code, DataList, Flex, Heading, Separator, Text } from '@radix-ui/themes'
import { CheckCircledIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import type { ComputeResult } from '@shared/ipc'
import { fmtCellValue } from './format'

export interface ComputeResultViewProps {
  result: ComputeResult
}

export function ComputeResultView({ result }: ComputeResultViewProps): React.JSX.Element {
  const failed = result.result === null

  return (
    <Flex direction="column" gap="3">
      <Flex align="center" gap="2" wrap="wrap">
        <Badge color="gray" variant="soft">
          expression
        </Badge>
        <Code size="2" variant="ghost">
          {result.expression}
        </Code>
      </Flex>

      {failed ? (
        <Callout.Root color="red" variant="soft">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>{result.error ?? 'Evaluation failed.'}</Callout.Text>
        </Callout.Root>
      ) : (
        <Flex align="center" gap="3" wrap="wrap">
          <CheckCircledIcon width="22" height="22" style={{ color: 'var(--green-11)' }} />
          <Heading size="7" className="wb-result-value" color="green">
            {result.formatted}
          </Heading>
        </Flex>
      )}

      {result.bindings.length > 0 ? (
        <Box>
          <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
            Inputs
          </Text>
          <DataList.Root size="1" orientation="horizontal">
            {result.bindings.map((b) => (
              <DataList.Item key={b.name}>
                <DataList.Label minWidth="80px">
                  <Code size="1" variant="ghost">
                    {b.name}
                  </Code>
                </DataList.Label>
                <DataList.Value>
                  <Text className="wb-result-value" size="1">
                    {fmtCellValue(b.value)}
                  </Text>
                </DataList.Value>
              </DataList.Item>
            ))}
          </DataList.Root>
        </Box>
      ) : null}

      {result.steps.length > 0 ? (
        <Box>
          <Separator size="4" mb="2" />
          <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
            Evaluation trace (post-order)
          </Text>
          <code className="wb-mono">
            {result.steps.map((s) => `${s.expression}  →  ${fmtCellValue(s.value)}`).join('\n')}
          </code>
        </Box>
      ) : null}
    </Flex>
  )
}
