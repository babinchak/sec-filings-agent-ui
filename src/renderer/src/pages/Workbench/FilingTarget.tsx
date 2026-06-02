// The filing-target control at the top of the Workbench: a ticker + fiscal
// year, lifted in index.tsx. Defaults to AAPL / FY2023. Mirrors the EdgarTools
// FilingTarget pattern (kept local — pages do not import across each other).

import { Flex, Text, TextField } from '@radix-ui/themes'

export interface FilingTargetProps {
  ticker: string
  fiscalYear: number
  onTickerChange: (ticker: string) => void
  onFiscalYearChange: (fiscalYear: number) => void
}

export function FilingTarget({
  ticker,
  fiscalYear,
  onTickerChange,
  onFiscalYearChange
}: FilingTargetProps): React.JSX.Element {
  return (
    <Flex align="end" gap="4" wrap="wrap">
      <label>
        <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
          Ticker
        </Text>
        <TextField.Root
          size="2"
          value={ticker}
          spellCheck={false}
          style={{ width: 120, textTransform: 'uppercase' }}
          onChange={(e) => onTickerChange(e.target.value)}
          placeholder="AAPL"
        />
      </label>
      <label>
        <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
          Fiscal year
        </Text>
        <TextField.Root
          size="2"
          type="number"
          value={String(fiscalYear)}
          style={{ width: 120 }}
          onChange={(e) => {
            const next = Number(e.target.value)
            if (Number.isFinite(next)) onFiscalYearChange(Math.trunc(next))
          }}
          placeholder="2023"
        />
      </label>
      <Text size="1" color="gray" style={{ paddingBottom: 8 }}>
        Statements load from this {ticker.trim().toUpperCase() || 'ticker'} 10-K for FY{fiscalYear}.
      </Text>
    </Flex>
  )
}
