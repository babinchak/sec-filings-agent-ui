import { useMemo, useState } from 'react'
import { Box, Button, Callout, Flex, Heading, Separator, Spinner, Text } from '@radix-ui/themes'
import { ExclamationTriangleIcon, ReloadIcon } from '@radix-ui/react-icons'
import type { FinanceBenchRecord } from '@shared/ipc'
import {
  useCuratedIds,
  useFinanceBenchList,
  useFinanceBenchSource,
  useRefreshFinanceBench
} from './hooks'
import { applyFilters, initialFilters, type FilterState } from './filtering'
import { SummaryStrip } from './SummaryStrip'
import { Filters } from './Filters'
import { RecordsTable } from './RecordsTable'
import { DetailSheet } from './DetailSheet'

function formatCachedAt(iso: string | null): string {
  if (!iso) return 'not cached yet'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString()
}

export default function FinanceBench(): React.JSX.Element {
  const list = useFinanceBenchList()
  const curated = useCuratedIds()
  const source = useFinanceBenchSource()
  const refresh = useRefreshFinanceBench()

  const [filters, setFilters] = useState<FilterState>(initialFilters)
  const [selected, setSelected] = useState<FinanceBenchRecord | null>(null)

  const records = useMemo<FinanceBenchRecord[]>(() => list.data ?? [], [list.data])
  const curatedSet = useMemo(() => new Set(curated.data ?? []), [curated.data])
  const filtered = useMemo(() => applyFilters(records, filters), [records, filters])

  return (
    <Flex direction="column" gap="4">
      <Flex justify="between" align="start" gap="4" wrap="wrap">
        <Box>
          <Heading size="6">FinanceBench</Heading>
          <Text color="gray" size="2">
            Browse the full FinanceBench open-source dataset. Questions in our curated corpus are
            badged.
          </Text>
        </Box>
        <Flex direction="column" align="end" gap="1">
          <Button variant="soft" loading={refresh.isPending} onClick={() => refresh.mutate()}>
            <ReloadIcon /> Refresh from GitHub
          </Button>
          <Text size="1" color="gray">
            Cached {formatCachedAt(source.data?.cachedAt ?? null)} · {source.data?.count ?? 0}{' '}
            records
          </Text>
        </Flex>
      </Flex>

      {refresh.isError && (
        <Callout.Root color="red">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>{(refresh.error as Error).message}</Callout.Text>
        </Callout.Root>
      )}

      {list.isPending ? (
        <Flex align="center" gap="2" py="6">
          <Spinner /> <Text>Loading FinanceBench dataset…</Text>
        </Flex>
      ) : list.isError ? (
        <Callout.Root color="red">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>{(list.error as Error).message}</Callout.Text>
        </Callout.Root>
      ) : (
        <Flex direction="column" gap="4">
          <SummaryStrip records={records} />
          <Filters records={records} filters={filters} onChange={setFilters} />
          <Separator size="4" />
          <Flex justify="between" align="center">
            <Text size="2" color="gray">
              Showing {filtered.length} of {records.length} questions
            </Text>
            {list.isFetching && <Spinner size="1" />}
          </Flex>
          <RecordsTable rows={filtered} curatedIds={curatedSet} onSelect={setSelected} />
        </Flex>
      )}

      <DetailSheet
        record={selected}
        curated={selected !== null && curatedSet.has(selected.financebench_id)}
        open={selected !== null}
        onOpenChange={(o) => !o && setSelected(null)}
      />
    </Flex>
  )
}
