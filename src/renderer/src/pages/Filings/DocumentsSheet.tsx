import {
  Badge,
  Callout,
  Dialog,
  Flex,
  IconButton,
  Link,
  ScrollArea,
  Spinner,
  Text
} from '@radix-ui/themes'
import { Cross2Icon, ExclamationTriangleIcon, ExternalLinkIcon } from '@radix-ui/react-icons'
import type { FilingRow } from '@shared/ipc'
import { useFilingDocuments } from './hooks'
import '../../components/detail-sheet.css'

function DocumentsBody({ cik, row }: { cik: string; row: FilingRow }): React.JSX.Element {
  const docs = useFilingDocuments(cik, row.accessionNumber)

  if (docs.isPending) {
    return (
      <Flex align="center" gap="2">
        <Spinner /> <Text>Loading documents…</Text>
      </Flex>
    )
  }
  if (docs.isError) {
    return (
      <Callout.Root color="red">
        <Callout.Icon>
          <ExclamationTriangleIcon />
        </Callout.Icon>
        <Callout.Text>{(docs.error as Error).message}</Callout.Text>
      </Callout.Root>
    )
  }
  if (docs.data.length === 0) {
    return (
      <Text size="2" color="gray">
        No documents found for this filing.
      </Text>
    )
  }
  return (
    <Flex direction="column" gap="2">
      {docs.data.map((doc) => (
        <Flex key={doc.name} align="center" justify="between" gap="3">
          <Flex direction="column" style={{ minWidth: 0 }}>
            <Link href={doc.url} target="_blank" rel="noreferrer" size="2" truncate>
              <ExternalLinkIcon style={{ verticalAlign: 'middle' }} /> {doc.name}
            </Link>
            {doc.description && (
              <Text size="1" color="gray">
                {doc.description}
              </Text>
            )}
          </Flex>
          <Badge color="gray" variant="soft">
            {doc.type}
          </Badge>
        </Flex>
      ))}
    </Flex>
  )
}

export function DocumentsSheet({
  cik,
  row,
  open,
  onOpenChange
}: {
  cik: string | null
  row: FilingRow | null
  open: boolean
  onOpenChange: (o: boolean) => void
}): React.JSX.Element {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="detail-sheet" aria-describedby={undefined}>
        <Flex direction="column" height="100%">
          <Flex justify="between" align="center" mb="3">
            <Dialog.Title mb="0">{row ? `${row.form} documents` : 'Documents'}</Dialog.Title>
            <Dialog.Close>
              <IconButton variant="ghost" color="gray" aria-label="Close">
                <Cross2Icon />
              </IconButton>
            </Dialog.Close>
          </Flex>

          {row && (
            <Flex direction="column" gap="1" mb="3">
              <Text size="2">
                <strong>Filed:</strong> {row.filingDate}
              </Text>
              {row.reportDate && (
                <Text size="2">
                  <strong>Period:</strong> {row.reportDate}
                </Text>
              )}
              <Text size="2">
                <strong>Accession:</strong> {row.accessionNumber}
              </Text>
              <Flex gap="3" mt="1">
                <Link href={row.primaryDocUrl} target="_blank" rel="noreferrer" size="2">
                  <ExternalLinkIcon style={{ verticalAlign: 'middle' }} /> Primary document
                </Link>
                <Link href={row.indexUrl} target="_blank" rel="noreferrer" size="2">
                  <ExternalLinkIcon style={{ verticalAlign: 'middle' }} /> Filing index
                </Link>
              </Flex>
            </Flex>
          )}

          <ScrollArea type="auto" scrollbars="vertical" style={{ flex: 1 }}>
            <Flex direction="column" gap="3" pr="4">
              {cik && row && <DocumentsBody cik={cik} row={row} />}
            </Flex>
          </ScrollArea>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
