import { Badge, Box, Callout, Flex, Heading, Separator, Text } from '@radix-ui/themes'
import { InfoCircledIcon } from '@radix-ui/react-icons'
import { CATALOG_INTRO, CATALOG_SECTIONS } from './catalog'
import { CapabilityCard } from './CapabilityCard'
import { SectionNav } from './SectionNav'
import { GotchasCallout } from './GotchasCallout'
import './edgar-tools.css'

export default function EdgarTools(): React.JSX.Element {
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

      <Callout.Root color="blue" variant="soft">
        <Callout.Icon>
          <InfoCircledIcon />
        </Callout.Icon>
        <Callout.Text>
          edgartools is the Python library the engine uses to pull SEC filings — fetch, parse, read
          narrative sections, and extract structured financials and XBRL facts. This page is a
          read-only capabilities tour run against American Express&apos;s fiscal-2022 10-K. Every
          &ldquo;Run live&rdquo; button is disabled because executing these calls requires the
          (deferred) Python sidecar.
        </Callout.Text>
      </Callout.Root>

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
                    <CapabilityCard key={capability.title} capability={capability} />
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
