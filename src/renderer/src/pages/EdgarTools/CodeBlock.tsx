import { Box, Text } from '@radix-ui/themes'

export function CodeBlock({ code }: { code: string }): React.JSX.Element {
  return (
    <Box>
      <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
        Example
      </Text>
      <code className="et-code">{code}</code>
    </Box>
  )
}

export function OutputBlock({ output }: { output: string }): React.JSX.Element {
  return (
    <Box>
      <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
        Sample output
      </Text>
      <code className="et-output">{output}</code>
    </Box>
  )
}
