// The tableId picker — the chaining the fixed EDGAR Tools cards can't do. A free
// text field (statement:<kind> / block:<i>) PLUS a live loader: "Load tables"
// calls list_tables against the current shared filing target and turns the
// catalog into a dropdown of "tableId — title", so you pick a table by name and
// the id flows straight into describe_table / fetch_table. Statement ids are
// always offered as quick picks even before loading.

import {
  Badge,
  Box,
  Button,
  Callout,
  Flex,
  Select,
  Spinner,
  Text,
  TextField
} from '@radix-ui/themes'
import { DownloadIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import type { FilingRef } from '@shared/ipc'
import { useLoadTables } from './hooks'

const STATEMENT_QUICK_PICKS = [
  'statement:income_statement',
  'statement:balance_sheet',
  'statement:cash_flow'
]

export interface TableIdFieldProps {
  value: string
  onChange: (tableId: string) => void
  /** The current shared filing target (null when the ticker is empty). */
  filingRef: FilingRef | null
  sidecarReady: boolean
}

export function TableIdField({
  value,
  onChange,
  filingRef,
  sidecarReady
}: TableIdFieldProps): React.JSX.Element {
  const load = useLoadTables()
  const canLoad = sidecarReady && filingRef !== null
  // Only surface a loaded catalog when it belongs to the CURRENT target — a
  // mutation's data/variables persist, so after the shared ticker/year/form
  // changes a stale AXP catalog must not be offered against a now-MSFT run.
  const v = load.variables
  const matchesTarget =
    filingRef !== null &&
    v !== undefined &&
    v.ticker === filingRef.ticker &&
    v.fiscalYear === filingRef.fiscalYear &&
    v.form === filingRef.form
  const tables = matchesTarget && load.isSuccess ? (load.data ?? []) : []

  return (
    <Flex direction="column" gap="2">
      <Flex gap="2" align="center" wrap="wrap">
        <TextField.Root
          size="2"
          value={value}
          spellCheck={false}
          placeholder="statement:income_statement"
          style={{ flex: 1, minWidth: 220, fontFamily: 'var(--code-font-family, monospace)' }}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        />
        <Button
          size="2"
          variant="soft"
          disabled={!canLoad || load.isPending}
          onClick={() => {
            if (filingRef) load.mutate(filingRef)
          }}
          title={canLoad ? undefined : 'Start the sidecar and set a ticker to load the catalog'}
        >
          {load.isPending ? <Spinner size="1" /> : <DownloadIcon />} Load tables
        </Button>
      </Flex>

      <Flex gap="1" wrap="wrap" align="center">
        <Text size="1" color="gray">
          quick picks:
        </Text>
        {STATEMENT_QUICK_PICKS.map((id) => (
          <Box key={id} asChild>
            <button type="button" className="tb-chip" onClick={() => onChange(id)}>
              <Badge variant={value === id ? 'solid' : 'soft'} color="green" size="1">
                {id.replace('statement:', '')}
              </Badge>
            </button>
          </Box>
        ))}
      </Flex>

      {tables.length > 0 ? (
        <Box>
          <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
            {tables.length} tables in {filingRef?.ticker} {filingRef?.form} — pick one:
          </Text>
          {/* Bind the picker only when the current id is actually in the catalog;
              a typed/free-text id (e.g. block:5) otherwise shows the placeholder. */}
          <Select.Root
            value={tables.some((t) => t.tableId === value) ? value : undefined}
            onValueChange={onChange}
          >
            <Select.Trigger placeholder="Choose a table…" style={{ minWidth: 320 }} />
            <Select.Content position="popper">
              {tables.map((t) => (
                <Select.Item key={t.tableId} value={t.tableId}>
                  {t.tableId} — {t.title}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </Box>
      ) : null}

      {matchesTarget && load.isError ? (
        <Callout.Root color="red" size="1" variant="soft">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>{load.error.message}</Callout.Text>
        </Callout.Root>
      ) : null}
    </Flex>
  )
}
