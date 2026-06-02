// The retrieval environment strip: the active embed model + dimension, the
// on-disk index directory, a warning when the Voyage key is missing (building
// needs it), and the inventory of already-built per-filing indexes. Pure
// presentation — the env query lives in index.tsx and is passed in.

import { Badge, Box, Callout, Card, Code, Flex, Spinner, Table, Text } from '@radix-ui/themes'
import { ExclamationTriangleIcon } from '@radix-ui/react-icons'
import type { RetrievalEnvStatus, RetrievalIndexInfo } from '@shared/ipc'

function formatBytes(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

function formatBuiltAt(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
}

export interface RetrievalStatusStripProps {
  status: RetrievalEnvStatus | undefined
  isLoading: boolean
  sidecarReady: boolean
}

export function RetrievalStatusStrip({
  status,
  isLoading,
  sidecarReady
}: RetrievalStatusStripProps): React.JSX.Element {
  return (
    <Card size="2">
      <Flex direction="column" gap="3">
        <Flex align="center" justify="between" gap="3" wrap="wrap">
          <Flex align="center" gap="3" wrap="wrap">
            <Text size="2" weight="medium">
              Retrieval environment
            </Text>
            {status ? (
              <>
                <Badge color="indigo" variant="soft">
                  {status.embedModel}
                </Badge>
                <Text size="1" color="gray">
                  dim{' '}
                  <Code size="1" variant="ghost">
                    {status.embedDim}
                  </Code>
                </Text>
                <Text size="1" color="gray">
                  rerank{' '}
                  <Code size="1" variant="ghost">
                    {status.rerankModel}
                  </Code>
                </Text>
                <Text size="1" color="gray">
                  transform{' '}
                  <Code size="1" variant="ghost">
                    {status.transformModel}
                  </Code>
                </Text>
              </>
            ) : null}
            {sidecarReady && isLoading && !status ? (
              <Flex align="center" gap="1">
                <Spinner size="1" />
                <Text size="1" color="gray">
                  loading…
                </Text>
              </Flex>
            ) : null}
            {!sidecarReady ? (
              <Text size="1" color="gray">
                start the sidecar to load the environment
              </Text>
            ) : null}
          </Flex>
        </Flex>

        {status ? (
          <Text size="1" color="gray">
            Indexes live at{' '}
            <Code size="1" variant="ghost">
              {status.indexDir}
            </Code>
          </Text>
        ) : null}

        {status && !status.voyageKeySet ? (
          <Callout.Root color="amber" variant="soft">
            <Callout.Icon>
              <ExclamationTriangleIcon />
            </Callout.Icon>
            <Callout.Text>
              <strong>VOYAGE_API_KEY is not set.</strong> Building an index (and embedding queries)
              calls the Voyage API. Add the key in <strong>Settings</strong> and restart the
              sidecar. Searching an already-built index also re-embeds the query, so it needs the
              key too. Reranking uses Voyage as well.
            </Callout.Text>
          </Callout.Root>
        ) : null}

        {status && !status.anthropicKeySet ? (
          <Callout.Root color="amber" variant="soft">
            <Callout.Icon>
              <ExclamationTriangleIcon />
            </Callout.Icon>
            <Callout.Text>
              <strong>ANTHROPIC_API_KEY is not set.</strong> Query <strong>Rewrite</strong> and{' '}
              <strong>HyDE</strong> ask <Code size="1">{status.transformModel}</Code> to transform
              the query first. Add the key in <strong>Settings</strong> and restart the sidecar to
              enable them; raw search still works without it.
            </Callout.Text>
          </Callout.Root>
        ) : null}

        {status ? <IndexInventory indexes={status.indexes} /> : null}
      </Flex>
    </Card>
  )
}

function IndexInventory({ indexes }: { indexes: RetrievalIndexInfo[] }): React.JSX.Element {
  if (indexes.length === 0) {
    return (
      <Box>
        <Text size="1" color="gray">
          No indexes built yet. Pick a target below and build one.
        </Text>
      </Box>
    )
  }

  return (
    <Box>
      <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
        Built indexes ({indexes.length})
      </Text>
      <Table.Root size="1" variant="surface">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell>Filing</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Company</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell align="right">Chunks</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell align="right">Tables</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Model</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell align="right">Size</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Built</Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {indexes.map((ix) => (
            <Table.Row key={`${ix.ticker}-${ix.fiscalYear}-${ix.form}`}>
              <Table.RowHeaderCell>
                <Code size="1" variant="ghost">
                  {ix.ticker} FY{ix.fiscalYear} {ix.form}
                </Code>
              </Table.RowHeaderCell>
              <Table.Cell>
                <Text size="1">{ix.company ?? '—'}</Text>
              </Table.Cell>
              <Table.Cell align="right">
                <Text size="1">{ix.chunkCount}</Text>
              </Table.Cell>
              <Table.Cell align="right">
                <Text size="1">{ix.tableChunkCount}</Text>
              </Table.Cell>
              <Table.Cell>
                <Text size="1" color="gray">
                  {ix.embedModel} · {ix.embedDim}d
                </Text>
              </Table.Cell>
              <Table.Cell align="right">
                <Text size="1" color="gray">
                  {formatBytes(ix.sizeBytes)}
                </Text>
              </Table.Cell>
              <Table.Cell>
                <Text size="1" color="gray">
                  {formatBuiltAt(ix.builtAt)}
                </Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  )
}
