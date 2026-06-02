// The live binding legend: one line per bound cell, e.g.
// "a = Net income = 96,995,000,000". Each line has a remove button so a letter
// can be freed without scrolling the table back to its row.

import { Badge, Box, Flex, IconButton, Text } from '@radix-ui/themes'
import { Cross2Icon } from '@radix-ui/react-icons'
import type { CellBinding } from './types'
import { fmtCellValue } from './format'

export interface BindingsLegendProps {
  bindings: CellBinding[]
  onRemove: (rowKey: string) => void
}

export function BindingsLegend({ bindings, onRemove }: BindingsLegendProps): React.JSX.Element {
  if (bindings.length === 0) {
    return (
      <Text size="1" color="gray">
        No cells bound yet. Click numeric rows in the statement to assign them letters.
      </Text>
    )
  }

  return (
    <Flex direction="column" gap="1">
      {bindings.map((b) => (
        <Flex key={b.rowKey} align="center" gap="2">
          <Badge color="indigo" variant="solid" size="1">
            {b.letter}
          </Badge>
          <Text size="1" color="gray">
            =
          </Text>
          <Text size="1">{b.label}</Text>
          <Text size="1" color="gray">
            =
          </Text>
          <Box className="wb-result-value">
            <Text size="1">{fmtCellValue(b.value)}</Text>
          </Box>
          <IconButton
            size="1"
            variant="ghost"
            color="gray"
            aria-label={`Unbind ${b.letter}`}
            onClick={() => onRemove(b.rowKey)}
          >
            <Cross2Icon />
          </IconButton>
        </Flex>
      ))}
    </Flex>
  )
}
