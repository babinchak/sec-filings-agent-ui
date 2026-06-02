import { useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import {
  Box,
  Callout,
  Card,
  Flex,
  Grid,
  Heading,
  Link,
  SegmentedControl,
  Spinner,
  Text
} from '@radix-ui/themes'
import { ExclamationTriangleIcon, InfoCircledIcon } from '@radix-ui/react-icons'
import type { CompanyMatch, FilingRow } from '@shared/ipc'
import { CompanySearch } from './CompanySearch'
import { FilingsTable } from './FilingsTable'
import { DocumentsSheet } from './DocumentsSheet'
import { useEdgarIdentity, useFilings } from './hooks'

type FormFilter = 'all' | '10-K' | '10-Q' | '8-K'
const ALL_FORMS = ['10-K', '10-Q', '8-K']

function FilingsPanel({
  company,
  formFilter
}: {
  company: CompanyMatch
  formFilter: FormFilter
}): React.JSX.Element {
  const [selected, setSelected] = useState<FilingRow | null>(null)
  const forms = formFilter === 'all' ? ALL_FORMS : [formFilter]
  const filings = useFilings(company.cik, forms)

  if (filings.isPending) {
    return (
      <Flex align="center" gap="2">
        <Spinner /> <Text>Loading filings…</Text>
      </Flex>
    )
  }
  if (filings.isError) {
    return (
      <Callout.Root color="red">
        <Callout.Icon>
          <ExclamationTriangleIcon />
        </Callout.Icon>
        <Callout.Text>{(filings.error as Error).message}</Callout.Text>
      </Callout.Root>
    )
  }
  if (filings.data.length === 0) {
    return (
      <Text color="gray">
        No {formFilter === 'all' ? '10-K / 10-Q / 8-K' : formFilter} filings found for{' '}
        {company.name}.
      </Text>
    )
  }

  return (
    <>
      <FilingsTable rows={filings.data} onShowDocuments={(row) => setSelected(row)} />
      <DocumentsSheet
        cik={company.cik}
        row={selected}
        open={selected !== null}
        onOpenChange={(o) => !o && setSelected(null)}
      />
    </>
  )
}

export default function Filings(): React.JSX.Element {
  const [company, setCompany] = useState<CompanyMatch | null>(null)
  const [formFilter, setFormFilter] = useState<FormFilter>('all')
  const identity = useEdgarIdentity()
  const identityMissing = identity.isSuccess && identity.data.trim().length === 0

  return (
    <Flex direction="column" gap="4">
      <Box>
        <Heading size="6">SEC Filings</Heading>
        <Text color="gray" size="2">
          Search companies and browse 10-K / 10-Q / 8-K filings live from EDGAR.
        </Text>
      </Box>

      {identityMissing && (
        <Callout.Root color="amber" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            No EDGAR identity is configured. Requests use a default User-Agent for now — set yours
            in{' '}
            <Link asChild>
              <RouterLink to="/settings">Settings</RouterLink>
            </Link>
            .
          </Callout.Text>
        </Callout.Root>
      )}

      <Grid columns={{ initial: '1', md: '320px 1fr' }} gap="4" align="start">
        <Card>
          <CompanySearch selectedCik={company?.cik ?? null} onSelect={setCompany} />
        </Card>

        <Box minWidth="0">
          {!company ? (
            <Card>
              <Flex align="center" justify="center" p="6">
                <Text color="gray">Search for a company to begin.</Text>
              </Flex>
            </Card>
          ) : (
            <Flex direction="column" gap="3">
              <Flex align="center" justify="between" gap="3" wrap="wrap">
                <Box>
                  <Heading size="4">{company.name}</Heading>
                  <Text size="1" color="gray">
                    {company.ticker} · CIK {company.cik}
                  </Text>
                </Box>
                <SegmentedControl.Root
                  size="1"
                  value={formFilter}
                  onValueChange={(v: string) => setFormFilter(v as FormFilter)}
                >
                  <SegmentedControl.Item value="all">All</SegmentedControl.Item>
                  <SegmentedControl.Item value="10-K">10-K</SegmentedControl.Item>
                  <SegmentedControl.Item value="10-Q">10-Q</SegmentedControl.Item>
                  <SegmentedControl.Item value="8-K">8-K</SegmentedControl.Item>
                </SegmentedControl.Root>
              </Flex>
              <FilingsPanel company={company} formFilter={formFilter} />
            </Flex>
          )}
        </Box>
      </Grid>
    </Flex>
  )
}
