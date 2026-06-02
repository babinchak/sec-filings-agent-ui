// Table Workbench — fetch a real financial statement and run auditable math on
// its cells. Pick a filing + statement, load it, click numeric rows to bind them
// to letters (a, b, c, …), then evaluate an expression over those bindings. Every
// result is an inspectable node: formatted value + named inputs + post-order trace.

import { useMemo, useRef, useState } from 'react'
import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Flex,
  Heading,
  Select,
  Separator,
  Spinner,
  Text,
  TextField
} from '@radix-ui/themes'
import { CheckCircledIcon, InfoCircledIcon, PlayIcon } from '@radix-ui/react-icons'
import type { LiveFinancialRow, StatementKind } from '@shared/ipc'
import { FilingTarget } from './FilingTarget'
import { SidecarStatusStrip } from './SidecarStatusStrip'
import { StatementTable } from './StatementTable'
import { BindingsLegend } from './BindingsLegend'
import { OperationPalette } from './OperationPalette'
import { ComputeResultView } from './ComputeResultView'
import {
  toFilingRef,
  useComputeFunctions,
  useEvaluate,
  useLoadStatement,
  useSidecarStatus
} from './hooks'
import type { CellBinding } from './types'
import './workbench.css'

const STATEMENTS: { value: StatementKind; label: string }[] = [
  { value: 'income_statement', label: 'Income statement' },
  { value: 'balance_sheet', label: 'Balance sheet' },
  { value: 'cash_flow', label: 'Cash flow' }
]

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/** The next free single-letter identifier given the letters already in use. */
function nextFreeLetter(used: Set<string>): string | null {
  for (const ch of LETTERS) {
    if (!used.has(ch)) return ch
  }
  return null
}

export default function Workbench(): React.JSX.Element {
  const [ticker, setTicker] = useState('AAPL')
  const [fiscalYear, setFiscalYear] = useState(2023)
  const [statement, setStatement] = useState<StatementKind>('income_statement')
  const [expression, setExpression] = useState('b / a')
  const [bindings, setBindings] = useState<CellBinding[]>([])

  const filingRef = toFilingRef(ticker, fiscalYear)

  const status = useSidecarStatus()
  const sidecarReady = status.data?.state === 'ready'

  const loadStatement = useLoadStatement()
  const evaluate = useEvaluate()
  const functions = useComputeFunctions(sidecarReady)

  const expressionRef = useRef<HTMLInputElement>(null)

  // letter -> value map sent to the evaluator; rowKey -> letter map for the table.
  const bindingValues = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const b of bindings) map[b.letter] = b.value
    return map
  }, [bindings])

  const assignments = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {}
    for (const b of bindings) map[b.rowKey] = b.letter
    return map
  }, [bindings])

  const runLoad = (): void => {
    // A fresh statement invalidates the old letter assignments.
    setBindings([])
    evaluate.reset()
    loadStatement.mutate({ ref: filingRef, statement })
  }

  const toggleRow = (rowKey: string, row: LiveFinancialRow): void => {
    if (row.value === null || !Number.isFinite(row.value)) return
    setBindings((prev) => {
      const existing = prev.find((b) => b.rowKey === rowKey)
      if (existing) return prev.filter((b) => b.rowKey !== rowKey)
      const letter = nextFreeLetter(new Set(prev.map((b) => b.letter)))
      if (letter === null) return prev
      return [...prev, { rowKey, letter, label: row.label, value: row.value as number }]
    })
  }

  const removeBinding = (rowKey: string): void => {
    setBindings((prev) => prev.filter((b) => b.rowKey !== rowKey))
  }

  const insertOperation = (name: string): void => {
    const input = expressionRef.current
    if (!input) {
      setExpression((prev) => `${prev}${name}(`)
      return
    }
    const start = input.selectionStart ?? expression.length
    const end = input.selectionEnd ?? expression.length
    const snippet = `${name}(`
    const next = expression.slice(0, start) + snippet + expression.slice(end)
    setExpression(next)
    // Restore focus + place the caret just after the inserted "name(".
    requestAnimationFrame(() => {
      input.focus()
      const caret = start + snippet.length
      input.setSelectionRange(caret, caret)
    })
  }

  const runEvaluate = (): void => {
    evaluate.mutate({ expression, bindings: bindingValues })
  }

  const canEvaluate = sidecarReady && expression.trim().length > 0 && !evaluate.isPending
  const loaded = loadStatement.data

  return (
    <Flex direction="column" gap="5" style={{ maxWidth: 1100 }}>
      <Box>
        <Flex align="center" gap="3" wrap="wrap" mb="2">
          <Heading size="6">Table Workbench</Heading>
          <Badge color="indigo" variant="soft">
            compute
          </Badge>
        </Flex>
        <Text color="gray" size="2">
          Pull a real financial statement, bind its cells to named inputs, and run auditable math
          over them. Every result is an inspectable node — named inputs, formula, formatted value,
          and a post-order evaluation trace.
        </Text>
      </Box>

      <SidecarStatusStrip status={status.data} isLoading={status.isLoading} />

      <FilingTarget
        ticker={ticker}
        fiscalYear={fiscalYear}
        onTickerChange={setTicker}
        onFiscalYearChange={setFiscalYear}
      />

      {!sidecarReady ? (
        <Callout.Root color="blue" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            Start the Python sidecar above to load statements and run calculations. It fetches the
            statement live from EDGAR; the evaluator is pure, deterministic Python (no network, no
            secrets).
          </Callout.Text>
        </Callout.Root>
      ) : (
        <Callout.Root color="green" variant="soft">
          <Callout.Icon>
            <CheckCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            Sidecar ready. Load a statement for <strong>{filingRef.ticker}</strong> FY{fiscalYear},
            click numeric rows to bind them to letters, then evaluate an expression below.
          </Callout.Text>
        </Callout.Root>
      )}

      {/* --- 1. Load a statement ------------------------------------------- */}
      <Card size="2">
        <Flex direction="column" gap="3">
          <Heading size="3">1. Load a statement</Heading>
          <Flex align="end" gap="3" wrap="wrap">
            <label>
              <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
                Statement
              </Text>
              <Select.Root
                value={statement}
                onValueChange={(v) => setStatement(v as StatementKind)}
              >
                <Select.Trigger style={{ minWidth: 200 }} />
                <Select.Content>
                  {STATEMENTS.map((s) => (
                    <Select.Item key={s.value} value={s.value}>
                      {s.label}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </label>
            <Button
              size="2"
              variant="solid"
              onClick={runLoad}
              disabled={!sidecarReady || loadStatement.isPending}
            >
              {loadStatement.isPending ? <Spinner size="1" /> : <PlayIcon />} Load statement
            </Button>
          </Flex>

          {loadStatement.isError ? (
            <Text size="2" color="red">
              {loadStatement.error.message}
            </Text>
          ) : null}

          {loaded ? (
            <>
              <Separator size="4" />
              <StatementTable
                statement={loaded}
                assignments={assignments}
                onToggleRow={toggleRow}
              />
            </>
          ) : (
            <Text size="1" color="gray">
              No statement loaded yet.
            </Text>
          )}
        </Flex>
      </Card>

      {/* --- 2. Bindings + expression -------------------------------------- */}
      <Card size="2">
        <Flex direction="column" gap="3">
          <Heading size="3">2. Bindings &amp; expression</Heading>

          <Box>
            <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
              Legend
            </Text>
            <BindingsLegend bindings={bindings} onRemove={removeBinding} />
          </Box>

          <Box>
            <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
              Operations
            </Text>
            <OperationPalette
              functions={functions.data}
              isPending={functions.isPending && sidecarReady}
              isError={functions.isError}
              error={functions.error}
              onInsert={insertOperation}
            />
          </Box>

          <Box>
            <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
              Expression
            </Text>
            <Flex align="center" gap="3" wrap="wrap">
              <TextField.Root
                ref={expressionRef}
                size="2"
                value={expression}
                spellCheck={false}
                placeholder="e.g. b / a"
                onChange={(e) => setExpression(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canEvaluate) runEvaluate()
                }}
                style={{ minWidth: 320, fontFamily: 'var(--code-font-family, monospace)' }}
              />
              <Button size="2" variant="solid" onClick={runEvaluate} disabled={!canEvaluate}>
                {evaluate.isPending ? <Spinner size="1" /> : <PlayIcon />} Compute
              </Button>
            </Flex>
            <Text size="1" color="gray" mt="1" style={{ display: 'block' }}>
              Reference bound letters (a, b, c, …) and palette operations. The evaluator runs the
              same bindings shown in the legend above.
            </Text>
          </Box>

          {evaluate.isError ? (
            <Text size="2" color="red">
              {evaluate.error.message}
            </Text>
          ) : null}
        </Flex>
      </Card>

      {/* --- 3. Inspectable result ----------------------------------------- */}
      {evaluate.data ? (
        <Card size="2">
          <Flex direction="column" gap="3">
            <Heading size="3">3. Result</Heading>
            <ComputeResultView result={evaluate.data} />
          </Flex>
        </Card>
      ) : null}
    </Flex>
  )
}
