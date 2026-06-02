import { Badge, Box, Button, Flex, ScrollArea, Table, Text } from '@radix-ui/themes'
import { CheckCircledIcon } from '@radix-ui/react-icons'
import type { FinanceBenchRecord } from '@shared/ipc'
import '../../components/sticky-table.css'

function truncate(text: string, max = 120): string {
  if (text.length <= max) return text
  return `${text.slice(0, max).trimEnd()}…`
}

export function RecordsTable({
  rows,
  curatedIds,
  onSelect
}: {
  rows: FinanceBenchRecord[]
  curatedIds: Set<string>
  onSelect: (record: FinanceBenchRecord) => void
}): React.JSX.Element {
  if (rows.length === 0) {
    return (
      <Box py="6">
        <Flex direction="column" align="center" gap="2">
          <Text size="3" weight="medium">
            No matching questions
          </Text>
          <Text size="2" color="gray">
            Try clearing a filter or changing your search.
          </Text>
        </Flex>
      </Box>
    )
  }

  return (
    <ScrollArea type="auto" scrollbars="vertical" style={{ height: 'calc(100vh - 380px)' }}>
      <Table.Root variant="surface" size="2" layout="fixed" className="sticky-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell width="150px">Company</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell width="170px">Document</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell width="150px">Type</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Question</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell width="110px">Corpus</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell width="80px" />
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((r) => (
            <Table.Row
              key={r.financebench_id}
              onClick={() => onSelect(r)}
              style={{ cursor: 'pointer' }}
            >
              <Table.Cell>
                <Text size="2" weight="medium">
                  {r.company}
                </Text>
              </Table.Cell>
              <Table.Cell>
                <Text size="1" color="gray">
                  {r.doc_name}
                </Text>
              </Table.Cell>
              <Table.Cell>
                <Badge color="indigo" variant="soft">
                  {r.question_type}
                </Badge>
              </Table.Cell>
              <Table.Cell>
                <Text size="2">{truncate(r.question)}</Text>
              </Table.Cell>
              <Table.Cell>
                {curatedIds.has(r.financebench_id) && (
                  <Badge color="green" variant="soft" radius="full">
                    <CheckCircledIcon /> in corpus
                  </Badge>
                )}
              </Table.Cell>
              <Table.Cell>
                <Button
                  size="1"
                  variant="ghost"
                  aria-label={`View detail for ${r.company} question`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect(r)
                  }}
                >
                  View
                </Button>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </ScrollArea>
  )
}
