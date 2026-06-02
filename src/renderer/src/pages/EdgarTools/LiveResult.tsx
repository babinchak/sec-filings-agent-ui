// Typed renderers for every live DTO. Each card hands its `liveMethod` plus the
// resolved result; we switch on the method (1:1 with EdgarLiveApi) so each DTO
// gets a renderer matched to its exact shape — no `any`, no shape-sniffing.

import { Badge, Box, DataList, Flex, Table, Text } from '@radix-ui/themes'
import type {
  LiveChunkStats,
  LiveContext,
  LiveFilingCandidate,
  LiveFilingMeta,
  LiveFinancialStatement,
  LiveGrep,
  LiveItem,
  LiveItems,
  LiveMargin,
  LiveRenderSummary,
  LiveSearch,
  LiveSections,
  LiveStructure,
  LiveTableMarkdown,
  LiveTotals,
  LiveXbrlQuery
} from '@shared/ipc'
import { OutputBlock } from './CodeBlock'
import type { LiveMethod } from './catalog'
import type { LiveResult } from './hooks'

// --- formatting helpers ----------------------------------------------------

/** Group-separated integer (or em dash for null). Big SEC numbers, readably. */
function fmtNum(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US')
}

/** Percentage with one decimal, from a 0..1 ratio. */
function fmtPct(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—'
  return `${(ratio * 100).toFixed(1)}%`
}

function dimensionBadge(dimensioned: boolean): React.JSX.Element {
  return dimensioned ? (
    <Badge color="amber" variant="soft" size="1">
      dimension
    </Badge>
  ) : (
    <Badge color="green" variant="soft" size="1">
      total
    </Badge>
  )
}

// --- per-DTO renderers -----------------------------------------------------

function FilingCandidates({ rows }: { rows: LiveFilingCandidate[] }): React.JSX.Element {
  if (rows.length === 0) return <EmptyResult />
  return (
    <Table.Root variant="surface" size="1">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeaderCell>Form</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Accession</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Filed</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Period of report</Table.ColumnHeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {rows.map((r) => (
          <Table.Row key={r.accessionNo}>
            <Table.Cell>{r.form}</Table.Cell>
            <Table.Cell>
              <Text size="1" style={{ fontFamily: 'var(--code-font-family, monospace)' }}>
                {r.accessionNo}
              </Text>
            </Table.Cell>
            <Table.Cell>{r.filingDate}</Table.Cell>
            <Table.Cell>{r.periodOfReport}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}

function FilingMetaView({ meta }: { meta: LiveFilingMeta }): React.JSX.Element {
  return (
    <DataList.Root size="2" orientation={{ initial: 'vertical', sm: 'horizontal' }}>
      <DataList.Item>
        <DataList.Label minWidth="120px">Company</DataList.Label>
        <DataList.Value>{meta.company}</DataList.Value>
      </DataList.Item>
      <DataList.Item>
        <DataList.Label minWidth="120px">CIK</DataList.Label>
        <DataList.Value>{meta.cik}</DataList.Value>
      </DataList.Item>
      <DataList.Item>
        <DataList.Label minWidth="120px">Accession</DataList.Label>
        <DataList.Value>{meta.accessionNo}</DataList.Value>
      </DataList.Item>
      <DataList.Item>
        <DataList.Label minWidth="120px">Form</DataList.Label>
        <DataList.Value>{meta.form}</DataList.Value>
      </DataList.Item>
      <DataList.Item>
        <DataList.Label minWidth="120px">Filing date</DataList.Label>
        <DataList.Value>{meta.filingDate}</DataList.Value>
      </DataList.Item>
      <DataList.Item>
        <DataList.Label minWidth="120px">Period of report</DataList.Label>
        <DataList.Value>{meta.periodOfReport}</DataList.Value>
      </DataList.Item>
      <DataList.Item>
        <DataList.Label minWidth="120px">Primary document</DataList.Label>
        <DataList.Value>{meta.primaryDocument}</DataList.Value>
      </DataList.Item>
      <DataList.Item>
        <DataList.Label minWidth="120px">URL</DataList.Label>
        <DataList.Value>
          <Text size="1" style={{ wordBreak: 'break-all' }}>
            {meta.url}
          </Text>
        </DataList.Value>
      </DataList.Item>
    </DataList.Root>
  )
}

function RenderSummaryView({ summary }: { summary: LiveRenderSummary }): React.JSX.Element {
  return (
    <Flex direction="column" gap="2">
      <Flex gap="2" wrap="wrap">
        <Badge variant="soft">text {fmtNum(summary.textLen)} chars</Badge>
        <Badge variant="soft">markdown {fmtNum(summary.markdownLen)} chars</Badge>
        <Badge variant="soft">html {fmtNum(summary.htmlLen)} chars</Badge>
      </Flex>
      {summary.markdownHeadings.length > 0 ? (
        <OutputBlock output={summary.markdownHeadings.join('\n')} />
      ) : null}
    </Flex>
  )
}

function SectionsView({ sections }: { sections: LiveSections }): React.JSX.Element {
  return (
    <Flex direction="column" gap="2">
      <Flex gap="2" wrap="wrap">
        <Badge variant="soft">business {fmtNum(sections.businessChars)} chars</Badge>
        <Badge variant="soft">risk factors {fmtNum(sections.riskFactorsChars)} chars</Badge>
        <Badge variant="soft">MD&amp;A {fmtNum(sections.mdnaChars)} chars</Badge>
      </Flex>
      <OutputBlock output={sections.businessPreview} />
    </Flex>
  )
}

function ItemsView({ items }: { items: LiveItems }): React.JSX.Element {
  if (items.items.length === 0) return <EmptyResult />
  return (
    <Flex gap="1" wrap="wrap">
      {items.items.map((label) => (
        <Badge key={label} variant="soft" color="gray">
          {label}
        </Badge>
      ))}
    </Flex>
  )
}

function GrepView({ grep }: { grep: LiveGrep }): React.JSX.Element {
  return (
    <Flex direction="column" gap="2">
      <Flex gap="2" align="center" wrap="wrap">
        <Badge variant="soft">{fmtNum(grep.matchCount)} matches</Badge>
        <Text size="1" color="gray">
          query: {grep.query}
        </Text>
      </Flex>
      {grep.matches.length > 0 ? (
        <OutputBlock output={grep.matches.map((m) => m.snippet).join('\n\n')} />
      ) : (
        <EmptyResult label="No matches in this filing." />
      )}
    </Flex>
  )
}

function FinancialStatementView({
  statement
}: {
  statement: LiveFinancialStatement
}): React.JSX.Element {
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
      </Flex>
      <Table.Root variant="surface" size="1">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell>Label</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>Dimension</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell justify="end">Value</Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {statement.data.map((row, i) => (
            <Table.Row key={`${row.label}-${i}`}>
              <Table.Cell>{row.label}</Table.Cell>
              <Table.Cell>{dimensionBadge(row.dimension)}</Table.Cell>
              <Table.Cell justify="end">
                <Text style={{ fontFamily: 'var(--code-font-family, monospace)' }}>
                  {fmtNum(row.value)}
                </Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Flex>
  )
}

function MarginView({ margin }: { margin: LiveMargin }): React.JSX.Element {
  return (
    <Flex direction="column" gap="2">
      <Badge variant="soft" color="gray">
        {margin.periodColumn}
      </Badge>
      <Flex gap="2" wrap="wrap">
        <Badge variant="soft">total revenue {fmtNum(margin.totalRevenue)}</Badge>
        <Badge variant="soft">net income {fmtNum(margin.netIncome)}</Badge>
        <Badge variant="soft" color="green" size="2">
          net profit margin {fmtPct(margin.netProfitMargin)}
        </Badge>
      </Flex>
    </Flex>
  )
}

function TotalsView({ totals }: { totals: LiveTotals }): React.JSX.Element {
  return (
    <Flex gap="2" wrap="wrap">
      <Badge variant="soft">net income {fmtNum(totals.netIncome)}</Badge>
      <Badge variant="soft">total assets {fmtNum(totals.totalAssets)}</Badge>
      <Badge variant="soft">total liabilities {fmtNum(totals.totalLiabilities)}</Badge>
      <Badge variant="soft">stockholders&apos; equity {fmtNum(totals.stockholdersEquity)}</Badge>
      <Badge variant="soft">operating cash flow {fmtNum(totals.operatingCashFlow)}</Badge>
      <Badge variant="soft" color="amber">
        get_revenue() {fmtNum(totals.revenueGetter)} (sub-line, not the headline)
      </Badge>
    </Flex>
  )
}

function XbrlView({ query }: { query: LiveXbrlQuery }): React.JSX.Element {
  if (query.rows.length === 0) return <EmptyResult />
  return (
    <Table.Root variant="surface" size="1">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeaderCell>Concept</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Label</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell justify="end">Value</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Period end</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Dimension member</Table.ColumnHeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {query.rows.map((r, i) => (
          <Table.Row key={`${r.concept}-${r.periodEnd}-${i}`}>
            <Table.Cell>
              <Text size="1" style={{ fontFamily: 'var(--code-font-family, monospace)' }}>
                {r.concept}
              </Text>
            </Table.Cell>
            <Table.Cell>{r.label}</Table.Cell>
            <Table.Cell justify="end">
              <Text style={{ fontFamily: 'var(--code-font-family, monospace)' }}>
                {fmtNum(r.value)}
                {r.unitRef ? <Text color="gray"> {r.unitRef}</Text> : null}
              </Text>
            </Table.Cell>
            <Table.Cell>{r.periodEnd}</Table.Cell>
            <Table.Cell>
              {r.isDimensioned ? (r.dimensionMemberLabel ?? '—') : dimensionBadge(false)}
            </Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}

function ChunkStatsView({ stats }: { stats: LiveChunkStats }): React.JSX.Element {
  return (
    <Flex gap="2" wrap="wrap">
      <Badge variant="soft">{fmtNum(stats.chunks)} chunks</Badge>
      <Badge variant="soft">avg {fmtNum(stats.avgChars)} chars</Badge>
      <Badge variant="soft" color="green">
        {fmtNum(stats.tableChunks)} table chunks
      </Badge>
    </Flex>
  )
}

function SearchView({ search }: { search: LiveSearch }): React.JSX.Element {
  return (
    <Flex direction="column" gap="2">
      <Badge variant="soft">{fmtNum(search.total)} total filings</Badge>
      {search.hits.length > 0 ? (
        <Table.Root variant="surface" size="1">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeaderCell justify="end">Score</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Form</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Company</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>Filed</Table.ColumnHeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {search.hits.map((h, i) => (
              <Table.Row key={`${h.company}-${h.filed}-${i}`}>
                <Table.Cell justify="end">{h.score.toFixed(2)}</Table.Cell>
                <Table.Cell>{h.form}</Table.Cell>
                <Table.Cell>{h.company}</Table.Cell>
                <Table.Cell>{h.filed}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      ) : (
        <EmptyResult />
      )}
    </Flex>
  )
}

function EmptyResult({ label = 'No rows returned.' }: { label?: string }): React.JSX.Element {
  return (
    <Text size="1" color="gray">
      {label}
    </Text>
  )
}

// --- dispatcher ------------------------------------------------------------

export interface LiveResultViewProps {
  method: LiveMethod
  result: LiveResult
}

/**
 * Render a live DTO with the renderer matched to the card's method. The switch
 * is exhaustive over EdgarLiveApi; each branch narrows `result` to its DTO via a
 * focused cast (the method <-> DTO pairing is guaranteed by EdgarLiveApi itself).
 */
export function LiveResultView({ method, result }: LiveResultViewProps): React.JSX.Element {
  switch (method) {
    case 'listFilings':
      return <FilingCandidates rows={result as LiveFilingCandidate[]} />
    case 'resolveFiling':
    case 'metadata':
      return <FilingMetaView meta={result as LiveFilingMeta} />
    case 'renderSummary':
      return <RenderSummaryView summary={result as LiveRenderSummary} />
    case 'sections':
      return <SectionsView sections={result as LiveSections} />
    case 'items':
      return <ItemsView items={result as LiveItems} />
    case 'item':
      return <OutputBlock output={(result as LiveItem).preview} />
    case 'structure':
      return <OutputBlock output={(result as LiveStructure).text} />
    case 'grep':
      return <GrepView grep={result as LiveGrep} />
    case 'financials':
      return <FinancialStatementView statement={result as LiveFinancialStatement} />
    case 'lineItemMargin':
      return <MarginView margin={result as LiveMargin} />
    case 'totals':
      return <TotalsView totals={result as LiveTotals} />
    case 'xbrlQuery':
      return <XbrlView query={result as LiveXbrlQuery} />
    case 'chunkStats':
      return <ChunkStatsView stats={result as LiveChunkStats} />
    case 'tableMarkdown':
      return <OutputBlock output={(result as LiveTableMarkdown).markdown} />
    case 'context':
      return <OutputBlock output={(result as LiveContext).context} />
    case 'search':
      return <SearchView search={result as LiveSearch} />
    default: {
      const _exhaustive: never = method
      return <EmptyResult label={`No renderer for ${String(_exhaustive)}`} />
    }
  }
}

/** A labeled wrapper so the live result reads as a distinct block below the sample. */
export function LiveResultBlock({ method, result }: LiveResultViewProps): React.JSX.Element {
  return (
    <Box>
      <Text size="1" color="green" weight="medium" mb="1" style={{ display: 'block' }}>
        Live result
      </Text>
      <LiveResultView method={method} result={result} />
    </Box>
  )
}
