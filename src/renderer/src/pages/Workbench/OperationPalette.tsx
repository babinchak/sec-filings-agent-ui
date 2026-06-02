// The operation palette: a clickable chip per built-in evaluator function
// (ComputeFunctionDoc). Clicking a chip inserts its name into the expression.
// The signature + description show in a tooltip so the palette stays compact.

import { Badge, Flex, Spinner, Text, Tooltip } from '@radix-ui/themes'
import type { ComputeFunctionDoc } from '@shared/ipc'

export interface OperationPaletteProps {
  functions: ComputeFunctionDoc[] | undefined
  isPending: boolean
  isError: boolean
  error: Error | null
  onInsert: (name: string) => void
}

export function OperationPalette({
  functions,
  isPending,
  isError,
  error,
  onInsert
}: OperationPaletteProps): React.JSX.Element {
  if (isPending) {
    return (
      <Flex align="center" gap="2">
        <Spinner size="1" />
        <Text size="1" color="gray">
          loading operations…
        </Text>
      </Flex>
    )
  }

  if (isError) {
    return (
      <Text size="1" color="red">
        {error?.message ?? 'Failed to load operations.'}
      </Text>
    )
  }

  if (!functions || functions.length === 0) {
    return (
      <Text size="1" color="gray">
        No operations available.
      </Text>
    )
  }

  return (
    <Flex gap="1" wrap="wrap">
      {functions.map((fn) => (
        <Tooltip key={fn.name} content={`${fn.signature} — ${fn.description}`}>
          <Badge
            variant="soft"
            color="indigo"
            size="2"
            role="button"
            tabIndex={0}
            style={{ cursor: 'pointer' }}
            onClick={() => onInsert(fn.name)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onInsert(fn.name)
              }
            }}
          >
            {fn.name}
          </Badge>
        </Tooltip>
      ))}
    </Flex>
  )
}
