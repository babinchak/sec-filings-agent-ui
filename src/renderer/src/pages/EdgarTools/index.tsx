import { useState } from 'react'
import { Badge, Box, Callout, Code, Flex, Heading, Separator, Text } from '@radix-ui/themes'
import { CheckCircledIcon, InfoCircledIcon } from '@radix-ui/react-icons'
import { CATALOG_INTRO, CATALOG_SECTIONS } from './catalog'
import { CapabilityCard } from './CapabilityCard'
import { SectionNav } from './SectionNav'
import { GotchasCallout } from './GotchasCallout'
import { FilingTarget } from './FilingTarget'
import { SidecarStatusStrip } from './SidecarStatusStrip'
import { toFilingRef, useSidecarStatus } from './hooks'
import './edgar-tools.css'

export default function EdgarTools(): React.JSX.Element {
  const [ticker, setTicker] = useState('AXP')
  const [fiscalYear, setFiscalYear] = useState(2022)
  const filingRef = toFilingRef(ticker, fiscalYear)

  const status = useSidecarStatus()
  const sidecarReady = status.data?.state === 'ready'

  return (
    <Flex direction="column" gap="5" style={{ maxWidth: 1100 }}>
      <Box>
        <Flex align="center" gap="3" wrap="wrap" mb="2">
          <Heading size="6">EDGAR Tools</Heading>
          <Badge color="indigo" variant="soft">
            edgartools
          </Badge>
        </Flex>
        <Text color="gray" size="2">
          {CATALOG_INTRO}
        </Text>
      </Box>

      <SidecarStatusStrip status={status.data} isLoading={status.isLoading} />

      <FilingTarget
        ticker={ticker}
        fiscalYear={fiscalYear}
        onTickerChange={setTicker}
        onFiscalYearChange={setFiscalYear}
      />

      {sidecarReady ? (
        <Callout.Root color="green" variant="soft">
          <Callout.Icon>
            <CheckCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            The sidecar is ready. Each &ldquo;Run live&rdquo; button executes the call against{' '}
            <strong>{filingRef.ticker}</strong>&apos;s fiscal-{fiscalYear} 10-K (the cross-EDGAR
            search card ignores the ticker/year). The code + sample output below each card is the
            American Express FY2022 reference; live results render beneath it.
          </Callout.Text>
        </Callout.Root>
      ) : (
        <Callout.Root color="blue" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            edgartools is the Python library the engine uses to pull SEC filings — fetch, parse,
            read narrative sections, and extract structured financials and XBRL facts. This page is
            a capabilities tour with American Express FY2022 reference content. To run the calls
            live, start the Python sidecar above; the first time, run <Code>uv sync</Code> in the
            <Code>sidecar/</Code> folder to provision its virtualenv.
          </Callout.Text>
        </Callout.Root>
      )}

      <GotchasCallout />

      <Separator size="4" />

      <Flex gap="6" align="start">
        <SectionNav sections={CATALOG_SECTIONS} />

        <Flex direction="column" gap="6" flexGrow="1" minWidth="0">
          {CATALOG_SECTIONS.map((section, i) => (
            <Box key={section.id} id={section.id} className="et-section">
              <Flex direction="column" gap="3">
                <Box>
                  <Heading size="5" mb="1">
                    {i + 1}. {section.title}
                  </Heading>
                  <Text color="gray" size="2">
                    {section.summary}
                  </Text>
                </Box>
                <Flex direction="column" gap="4">
                  {section.capabilities.map((capability) => (
                    <CapabilityCard
                      key={capability.title}
                      capability={capability}
                      filingRef={filingRef}
                      sidecarReady={sidecarReady}
                    />
                  ))}
                </Flex>
              </Flex>
            </Box>
          ))}
        </Flex>
      </Flex>
    </Flex>
  )
}
