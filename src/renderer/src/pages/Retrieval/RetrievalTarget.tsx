// The shared filing-target control: a ticker + fiscal year, lifted in index.tsx
// and threaded to the build/search controls so the whole lab operates on one
// filing. Defaults to AAPL / FY2023. Mirrors the EdgarTools FilingTarget shape.

import { Flex, Text, TextField } from '@radix-ui/themes'

export interface RetrievalTargetProps {
  ticker: string
  fiscalYear: number
  onTickerChange: (ticker: string) => void
  onFiscalYearChange: (fiscalYear: number) => void
}

export function RetrievalTarget({
  ticker,
  fiscalYear,
  onTickerChange,
  onFiscalYearChange
}: RetrievalTargetProps): React.JSX.Element {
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
        Build, search, and inspect the {ticker.trim().toUpperCase() || 'ticker'} 10-K for FY
        {fiscalYear}.
      </Text>
    </Flex>
  )
}
