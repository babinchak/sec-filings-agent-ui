// Renders a RetrievalTransform artifact so the rewrite / HyDE step is inspectable
// rather than a black box:
//   - rewrite: original -> rewritten,
//   - hyde:    original + the generated hypothetical answer document (in a
//              monospace / quoted block),
// plus a small note of exactly which text the dense vs lexical ranker used
// (denseQuery / lexicalQuery) and the Anthropic model that produced it.
// When mode === 'raw' the panel renders nothing (the caller should collapse it).
// Shared by the search-result transform panel AND the standalone preview.

import { Badge, Box, Card, Code, Flex, Heading, Separator, Text } from '@radix-ui/themes'
import { ArrowRightIcon, MagicWandIcon } from '@radix-ui/react-icons'
import type { RetrievalTransform } from '@shared/ipc'

const MODE_LABEL: Record<RetrievalTransform['mode'], string> = {
  raw: 'Raw',
  rewrite: 'Rewrite',
  hyde: 'HyDE'
}

const MODE_COLOR: Record<RetrievalTransform['mode'], 'gray' | 'jade' | 'iris'> = {
  raw: 'gray',
  rewrite: 'jade',
  hyde: 'iris'
}

export interface QueryTransformPanelProps {
  transform: RetrievalTransform
  /** Heading shown atop the card (e.g. "Query transform" or "Preview"). */
  title?: string
}

export function QueryTransformPanel({
  transform,
  title = 'Query transform'
}: QueryTransformPanelProps): React.JSX.Element | null {
  // Raw mode carries no LLM output — nothing to inspect.
  if (transform.mode === 'raw') return null

  return (
    <Card size="2">
      <Flex direction="column" gap="3">
        <Flex align="center" gap="2" wrap="wrap">
          <MagicWandIcon />
          <Heading size="2">{title}</Heading>
          <Badge color={MODE_COLOR[transform.mode]} variant="soft" size="1">
            {MODE_LABEL[transform.mode]}
          </Badge>
          {transform.model ? (
            <Badge color="gray" variant="soft" size="1">
              {transform.model}
            </Badge>
          ) : null}
        </Flex>

        {/* Original query (always present once a transform ran). */}
        <Box>
          <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
            Original query
          </Text>
          <Text size="2" className="rl-transform-original">
            {transform.original}
          </Text>
        </Box>

        {transform.mode === 'rewrite' ? (
          <Box>
            <Flex align="center" gap="2" mb="1">
              <ArrowRightIcon color="var(--jade-9)" />
              <Text size="1" color="gray" weight="medium">
                Rewritten query
              </Text>
            </Flex>
            <Text size="2" className="rl-transform-rewritten">
              {transform.rewritten ?? '—'}
            </Text>
          </Box>
        ) : null}

        {transform.mode === 'hyde' ? (
          <Box>
            <Flex align="center" gap="2" mb="1">
              <ArrowRightIcon color="var(--iris-9)" />
              <Text size="1" color="gray" weight="medium">
                Hypothetical answer document (HyDE)
              </Text>
            </Flex>
            <Box className="rl-hyde-doc">
              <Text size="1" className="rl-chunk-text">
                {transform.hydeDoc ?? '—'}
              </Text>
            </Box>
          </Box>
        ) : null}

        <Separator size="4" />

        {/* Exactly which text each ranker consumed — the whole point of surfacing this. */}
        <Flex direction="column" gap="2">
          <Text size="1" color="gray" weight="medium">
            What each ranker actually used
          </Text>
          <Flex gap="2" align="start" wrap="wrap">
            <Badge color="indigo" variant="soft" size="1">
              dense
            </Badge>
            <Code size="1" variant="soft" className="rl-transform-rankertext">
              {transform.denseQuery}
            </Code>
          </Flex>
          <Flex gap="2" align="start" wrap="wrap">
            <Badge color="amber" variant="soft" size="1">
              lexical
            </Badge>
            <Code size="1" variant="soft" className="rl-transform-rankertext">
              {transform.lexicalQuery}
            </Code>
          </Flex>
          {transform.mode === 'hyde' ? (
            <Text size="1" color="gray">
              HyDE embeds the hypothetical document for the dense ranker; the lexical (BM25) ranker
              still uses the original query text, never the HyDE doc.
            </Text>
          ) : null}
        </Flex>
      </Flex>
    </Card>
  )
}
