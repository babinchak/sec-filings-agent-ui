import { Box, Flex, Heading, Text } from '@radix-ui/themes'
import type { CatalogSection } from './catalog'
import './section-nav.css'

export function SectionNav({ sections }: { sections: CatalogSection[] }): React.JSX.Element {
  return (
    <Box className="et-nav" flexShrink="0">
      <Flex direction="column" gap="2" position="sticky" top="0" py="1">
        <Text size="1" color="gray" weight="bold">
          SECTIONS
        </Text>
        <Flex direction="column" gap="1" asChild>
          <nav>
            {sections.map((s, i) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="et-nav-link"
                onClick={(e) => {
                  e.preventDefault()
                  document
                    .getElementById(s.id)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
              >
                <Heading size="1" as="h3" weight="medium" trim="both">
                  {i + 1}. {s.title}
                </Heading>
              </a>
            ))}
          </nav>
        </Flex>
      </Flex>
    </Box>
  )
}
