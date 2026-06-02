import { useState } from 'react'
import {
  Badge,
  Box,
  Callout,
  Card,
  Flex,
  ScrollArea,
  Spinner,
  Text,
  TextField
} from '@radix-ui/themes'
import { ExclamationTriangleIcon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import type { CompanyMatch } from '@shared/ipc'
import { useCompanySearch } from './hooks'

function MatchRow({
  match,
  selected,
  onSelect
}: {
  match: CompanyMatch
  selected: boolean
  onSelect: (m: CompanyMatch) => void
}): React.JSX.Element {
  return (
    <Card
      asChild
      variant={selected ? 'classic' : 'surface'}
      style={{ cursor: 'pointer', borderColor: selected ? 'var(--accent-8)' : undefined }}
    >
      <button type="button" onClick={() => onSelect(match)}>
        <Flex align="center" justify="between" gap="3">
          <Box style={{ minWidth: 0 }}>
            <Text as="div" size="2" weight="medium" truncate>
              {match.name}
            </Text>
            <Text as="div" size="1" color="gray">
              CIK {match.cik}
            </Text>
          </Box>
          <Badge color="indigo" variant="soft">
            {match.ticker}
          </Badge>
        </Flex>
      </button>
    </Card>
  )
}

export function CompanySearch({
  selectedCik,
  onSelect
}: {
  selectedCik: string | null
  onSelect: (m: CompanyMatch) => void
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const search = useCompanySearch(query)
  const trimmed = query.trim()

  return (
    <Flex direction="column" gap="3">
      <TextField.Root
        size="2"
        placeholder="Search companies (ticker or name)…"
        value={query}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
      >
        <TextField.Slot>
          <MagnifyingGlassIcon height="16" width="16" />
        </TextField.Slot>
        {search.isFetching && (
          <TextField.Slot side="right">
            <Spinner size="1" />
          </TextField.Slot>
        )}
      </TextField.Root>

      {trimmed.length > 0 && trimmed.length < 2 && (
        <Text size="1" color="gray">
          Type at least 2 characters to search.
        </Text>
      )}

      {search.isError && (
        <Callout.Root color="red" size="1">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>{(search.error as Error).message}</Callout.Text>
        </Callout.Root>
      )}

      {search.isSuccess && search.data.length === 0 && (
        <Text size="2" color="gray">
          No companies match “{trimmed}”.
        </Text>
      )}

      {search.isSuccess && search.data.length > 0 && (
        <ScrollArea type="auto" scrollbars="vertical" style={{ maxHeight: 'calc(100vh - 240px)' }}>
          <Flex direction="column" gap="2" pr="2">
            {search.data.map((match) => (
              <MatchRow
                key={match.cik}
                match={match}
                selected={match.cik === selectedCik}
                onSelect={onSelect}
              />
            ))}
          </Flex>
        </ScrollArea>
      )}
    </Flex>
  )
}
