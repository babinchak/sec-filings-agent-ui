// The shared filing target at the top of the Tool Bench: ticker (with company
// autocomplete) + fiscal year + form. Lifted once and merged into every
// filing-ref tool's args, and used by the tableId loader — so you set the filing
// once and exercise the whole ladder against it. Mirrors the lifted-target
// pattern the EDGAR Tools / Workbench / Retrieval pages already use.

import { Card, Flex, Select, Text, TextField } from '@radix-ui/themes'
import { TickerField } from './TickerField'

const FORMS = ['10-K', '10-Q', '8-K', '20-F']

export interface SharedTargetProps {
  ticker: string
  fiscalYear: number
  form: string
  onTickerChange: (ticker: string) => void
  onFiscalYearChange: (year: number) => void
  onFormChange: (form: string) => void
}

export function SharedTarget({
  ticker,
  fiscalYear,
  form,
  onTickerChange,
  onFiscalYearChange,
  onFormChange
}: SharedTargetProps): React.JSX.Element {
  return (
    <Card size="2">
      <Flex align="end" gap="4" wrap="wrap">
        <Flex direction="column" gap="1">
          <Text size="1" color="gray" weight="medium">
            Ticker
          </Text>
          <TickerField value={ticker} onChange={onTickerChange} />
        </Flex>
        <Flex direction="column" gap="1">
          <Text size="1" color="gray" weight="medium">
            Fiscal year
          </Text>
          <TextField.Root
            size="2"
            type="number"
            // Empty input is an "unset" (NaN) state, not 0 — so Run stays disabled
            // and the user can clear and retype the year.
            value={Number.isFinite(fiscalYear) ? String(fiscalYear) : ''}
            style={{ width: 110 }}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const raw = e.target.value.trim()
              if (raw === '') {
                onFiscalYearChange(Number.NaN)
                return
              }
              const next = Number(raw)
              if (Number.isFinite(next)) onFiscalYearChange(Math.trunc(next))
            }}
            placeholder="2022"
          />
        </Flex>
        <Flex direction="column" gap="1">
          <Text size="1" color="gray" weight="medium">
            Form
          </Text>
          <Select.Root value={form} onValueChange={onFormChange}>
            <Select.Trigger style={{ width: 110 }} />
            <Select.Content position="popper">
              {FORMS.map((f) => (
                <Select.Item key={f} value={f}>
                  {f}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </Flex>
        <Text size="1" color="gray" style={{ paddingBottom: 8, maxWidth: 360 }}>
          Filing-ref tools run against this target. Tools that ignore it (cross-EDGAR search,
          compute, query embedding) are marked on their card.
        </Text>
      </Flex>
    </Card>
  )
}
