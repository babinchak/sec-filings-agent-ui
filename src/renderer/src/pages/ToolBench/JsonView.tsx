// The raw-JSON fallback renderer — the agent's-eye view of a tool result. Used
// directly for tools without a bespoke DTO renderer (retrieval / edgar / compute
// functions) and as the "Raw JSON" tab for the ones that do. Pretty-prints the
// value and offers a one-click copy so the wire shape can be handed to a reader
// or pasted into a prompt.

import { useEffect, useRef, useState } from 'react'
import { Box, Button, Flex } from '@radix-ui/themes'
import { CheckIcon, ClipboardIcon } from '@radix-ui/react-icons'

function stringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? String(value)
  } catch {
    return String(value)
  }
}

export function JsonView({ value }: { value: unknown }): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const text = stringify(value)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  const onCopy = (): void => {
    void navigator.clipboard.writeText(text)
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Flex direction="column" gap="2">
      <Flex justify="end">
        <Button variant="soft" size="1" onClick={onCopy}>
          {copied ? <CheckIcon /> : <ClipboardIcon />} {copied ? 'Copied' : 'Copy JSON'}
        </Button>
      </Flex>
      <Box className="tb-json-scroll">
        <code className="tb-json">{text}</code>
      </Box>
    </Flex>
  )
}
