// The loaded financial statement, rendered as a selectable table. Clicking a
// row toggles a binding: an assigned row carries the identifier it was given
// (a, b, c, …); clicking it again frees that identifier. Dimension rows and
// null-valued rows have no numeric cell to bind, so they read inert.

import { Badge, Flex, Table, Text } from '@radix-ui/themes'
import type { LiveFinancialRow, LiveFinancialStatement } from '@shared/ipc'
import { fmtCellValue } from './format'

export interface StatementTableProps {
  statement: LiveFinancialStatement
  /** rowKey -> identifier (a, b, c, …) for every currently-bound row. */
  assignments: Record<string, string>
  onToggleRow: (rowKey: string, row: LiveFinancialRow) => void
}

/** A stable key for a statement row (label + index — labels can repeat). */
export function rowKeyFor(row: LiveFinancialRow, index: number): string {
  return `${row.label}#${index}`
}

/** Whether a row exposes a single numeric cell that can be bound to a letter. */
export function isBindableRow(row: LiveFinancialRow): boolean {
  return !row.dimension && row.value !== null && Number.isFinite(row.value)
}

export function StatementTable({
  statement,
  assignments,
  onToggleRow
}: StatementTableProps): React.JSX.Element {
  return (
    <Flex direction="column" gap="2">
      <Flex gap="2" wrap="wrap" align="center">
        <Badge variant="soft">{statement.statement}</Badge>
        <Badge variant="soft" color="gray">
          {statement.periodColumn}
        </Badge>
        <Text size="1" color="gray">
          {statement.rows}×{statement.cols}
        </Text>
        <Text size="1" color="gray">
          Click a numeric row to bind it to the next free letter.
        </Text>
      </Flex>

      <Table.Root variant="surface" size="1">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell style={{ width: 48 }}>Bind</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Label</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell justify="end">{statement.periodColumn}</Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {statement.data.map((row, i) => {
            const key = rowKeyFor(row, i)
            const bindable = isBindableRow(row)
            const letter = assignments[key]
            const selected = letter !== undefined

            return (
              <Table.Row
                key={key}
                className={bindable ? 'wb-row' : 'wb-row-inert'}
                data-selected={selected ? 'true' : undefined}
                onClick={bindable ? () => onToggleRow(key, row) : undefined}
              >
                <Table.Cell>
                  {letter !== undefined ? (
                    <Badge color="indigo" variant="solid" size="1">
                      {letter}
                    </Badge>
                  ) : bindable ? null : (
                    <Text size="1" color="gray">
                      —
                    </Text>
                  )}
                </Table.Cell>
                <Table.Cell>
                  <Text size="1" style={{ paddingLeft: row.dimension ? 'var(--space-3)' : 0 }}>
                    {row.label}
                  </Text>
                </Table.Cell>
                <Table.Cell justify="end">
                  <Text className="wb-result-value" size="1">
                    {fmtCellValue(row.value)}
                  </Text>
                </Table.Cell>
              </Table.Row>
            )
          })}
        </Table.Body>
      </Table.Root>
    </Flex>
  )
}
