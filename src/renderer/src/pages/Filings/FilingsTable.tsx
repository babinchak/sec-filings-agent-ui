import { Badge, Button, Link, ScrollArea, Table, Text } from '@radix-ui/themes'
import { ExternalLinkIcon, FileIcon } from '@radix-ui/react-icons'
import type { FilingRow } from '@shared/ipc'
import '../../components/sticky-table.css'

function FormBadge({ form }: { form: string }): React.JSX.Element {
  const color = form.startsWith('10-K')
    ? 'indigo'
    : form.startsWith('10-Q')
      ? 'cyan'
      : form.startsWith('8-K')
        ? 'amber'
        : 'gray'
  return (
    <Badge color={color} variant="soft">
      {form}
    </Badge>
  )
}

export function FilingsTable({
  rows,
  onShowDocuments
}: {
  rows: FilingRow[]
  onShowDocuments: (row: FilingRow) => void
}): React.JSX.Element {
  return (
    <ScrollArea type="auto" scrollbars="vertical" style={{ height: 'calc(100vh - 320px)' }}>
      <Table.Root variant="surface" size="2" layout="fixed" className="sticky-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell width="90px">Form</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell width="120px">Filed</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell width="120px">Period</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Accession</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell width="190px" align="right">
              Actions
            </Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={row.accessionNumber}>
              <Table.Cell>
                <FormBadge form={row.form} />
              </Table.Cell>
              <Table.Cell>{row.filingDate}</Table.Cell>
              <Table.Cell>{row.reportDate || <Text color="gray">—</Text>}</Table.Cell>
              <Table.Cell>
                <Text size="1" color="gray">
                  {row.accessionNumber}
                </Text>
              </Table.Cell>
              <Table.Cell align="right">
                <Link href={row.primaryDocUrl} target="_blank" rel="noreferrer" size="1" mr="3">
                  <ExternalLinkIcon style={{ verticalAlign: 'middle' }} /> Open
                </Link>
                <Button size="1" variant="soft" color="gray" onClick={() => onShowDocuments(row)}>
                  <FileIcon /> Documents
                </Button>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </ScrollArea>
  )
}
