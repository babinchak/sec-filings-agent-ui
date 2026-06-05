// Ticker input with company autocomplete — the best UX for the shared filing
// target. Typing both updates the ticker value (usable immediately) and queries
// edgar.searchCompanies; a dropdown of matches lets you pick by company name.
// Selection sets the ticker to the match's symbol. Mirrors the Filings page's
// CompanySearch, condensed into a single combobox field.

import { useEffect, useRef, useState } from 'react'
import { Badge, Box, Card, Flex, ScrollArea, Spinner, Text, TextField } from '@radix-ui/themes'
import { MagnifyingGlassIcon } from '@radix-ui/react-icons'
import type { CompanyMatch } from '@shared/ipc'
import { useCompanySearch } from '../Filings/hooks'

export interface TickerFieldProps {
  value: string
  onChange: (ticker: string) => void
}

export function TickerField({ value, onChange }: TickerFieldProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const search = useCompanySearch(query)

  // Clear any pending blur-close timer if the field unmounts mid-countdown.
  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current)
    },
    []
  )

  const select = (m: CompanyMatch): void => {
    onChange(m.ticker.toUpperCase())
    setQuery('')
    setOpen(false)
  }

  const showMenu = open && query.trim().length >= 2

  return (
    <Box style={{ position: 'relative', width: 200 }}>
      <TextField.Root
        size="2"
        value={value}
        spellCheck={false}
        placeholder="AXP"
        style={{ textTransform: 'uppercase' }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Delay so an item's onMouseDown registers before the menu closes.
          blurTimer.current = setTimeout(() => setOpen(false), 120)
        }}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          const next = e.target.value
          onChange(next.toUpperCase())
          setQuery(next)
          setOpen(true)
        }}
      >
        <TextField.Slot>
          <MagnifyingGlassIcon height="14" width="14" />
        </TextField.Slot>
        {search.isFetching ? (
          <TextField.Slot side="right">
            <Spinner size="1" />
          </TextField.Slot>
        ) : null}
      </TextField.Root>

      {showMenu && search.isSuccess && search.data.length > 0 ? (
        <Card
          size="1"
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            zIndex: 20,
            width: 320,
            marginTop: 4
          }}
          onMouseDown={(e) => {
            // Keep focus on the input (prevents the blur-close race).
            if (blurTimer.current) clearTimeout(blurTimer.current)
            e.preventDefault()
          }}
        >
          <ScrollArea type="auto" scrollbars="vertical" style={{ maxHeight: 260 }}>
            <Flex direction="column" gap="1" pr="2">
              {search.data.map((m) => (
                <Box key={m.cik} asChild>
                  <button type="button" className="tb-ticker-option" onClick={() => select(m)}>
                    <Flex align="center" justify="between" gap="2">
                      <Text size="1" truncate style={{ minWidth: 0 }}>
                        {m.name}
                      </Text>
                      <Badge color="indigo" variant="soft" size="1">
                        {m.ticker}
                      </Badge>
                    </Flex>
                  </button>
                </Box>
              ))}
            </Flex>
          </ScrollArea>
        </Card>
      ) : null}
    </Box>
  )
}
