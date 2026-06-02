// Renders a RetrievalSearchResult so EVERY retrieval layer is legible:
//   1. the query embedding (dim, L2 norm, leading dimensions),
//   2. the pre-fusion candidate counts (dense vs lexical),
//   3. a per-hit table that surfaces the fused score AND both raw ranker
//      ranks + scores side by side, so dense-only / lexical-only / both is
//      obvious at a glance — the whole point of owning this layer ourselves.

import { useState } from 'react'
import {
  Badge,
  Box,
  Card,
  Code,
  Flex,
  Heading,
  Separator,
  Table,
  Text,
  Tooltip
} from '@radix-ui/themes'
import { ArrowDownIcon, ArrowUpIcon, MinusIcon, TableIcon } from '@radix-ui/react-icons'
import type { RetrievalHit, RetrievalQueryEmbedding, RetrievalSearchResult } from '@shared/ipc'
import { QueryTransformPanel } from './QueryTransformPanel'

const TEXT_PREVIEW_CHARS = 320

/** A null-aware numeric cell: shows an em-dash so missing rankers are obvious. */
function num(value: number | null, digits: number): React.JSX.Element {
  if (value == null) {
    return (
      <Text size="1" color="gray">
        —
      </Text>
    )
  }
  return <Text size="1">{value.toFixed(digits)}</Text>
}

function rank(value: number | null): React.JSX.Element {
  if (value == null) {
    return (
      <Text size="1" color="gray">
        —
      </Text>
    )
  }
  return <Text size="1">#{value}</Text>
}

/** Which rankers surfaced this hit — the provenance badge. */
function provenanceBadge(hit: RetrievalHit): React.JSX.Element {
  const inDense = hit.denseRank != null
  const inLexical = hit.lexicalRank != null
  if (inDense && inLexical) {
    return (
      <Badge color="grass" variant="soft" size="1">
        both
      </Badge>
    )
  }
  if (inDense) {
    return (
      <Badge color="indigo" variant="soft" size="1">
        dense only
      </Badge>
    )
  }
  if (inLexical) {
    return (
      <Badge color="amber" variant="soft" size="1">
        lexical only
      </Badge>
    )
  }
  return (
    <Badge color="gray" variant="soft" size="1">
      —
    </Badge>
  )
}

/**
 * The rerank reshuffle indicator: an up/down arrow comparing a hit's final rank
 * to its pre-rerank fusedRank, so the reorder is obvious. A smaller final rank
 * means it moved UP. Only meaningful when the result was reranked.
 */
function rerankMovement(hit: RetrievalHit): React.JSX.Element {
  const delta = hit.fusedRank - hit.rank // positive == moved up
  if (delta > 0) {
    return (
      <Tooltip content={`Reranked up ${delta} from fused #${hit.fusedRank}`}>
        <Flex align="center" gap="1" style={{ color: 'var(--grass-11)' }}>
          <ArrowUpIcon width="12" height="12" />
          <Text size="1">{delta}</Text>
        </Flex>
      </Tooltip>
    )
  }
  if (delta < 0) {
    return (
      <Tooltip content={`Reranked down ${-delta} from fused #${hit.fusedRank}`}>
        <Flex align="center" gap="1" style={{ color: 'var(--tomato-11)' }}>
          <ArrowDownIcon width="12" height="12" />
          <Text size="1">{-delta}</Text>
        </Flex>
      </Tooltip>
    )
  }
  return (
    <Tooltip content="Unchanged by reranking">
      <Flex align="center" gap="1" style={{ color: 'var(--gray-9)' }}>
        <MinusIcon width="12" height="12" />
      </Flex>
    </Tooltip>
  )
}

export interface SearchResultsProps {
  result: RetrievalSearchResult
}

export function SearchResults({ result }: SearchResultsProps): React.JSX.Element {
  return (
    <Flex direction="column" gap="4">
      {result.transform.mode !== 'raw' ? (
        <QueryTransformPanel transform={result.transform} />
      ) : null}

      <QueryEmbeddingPanel embedding={result.queryEmbedding} />

      <Card size="2">
        <Flex direction="column" gap="2">
          <Heading size="2">Candidate pools (pre-fusion)</Heading>
          <Flex gap="4" wrap="wrap" align="center">
            <Flex align="center" gap="2">
              <Badge color="indigo" variant="soft">
                dense
              </Badge>
              <Text size="2">
                <strong>{result.denseCandidates}</strong> candidates
              </Text>
            </Flex>
            <Flex align="center" gap="2">
              <Badge color="amber" variant="soft">
                lexical
              </Badge>
              <Text size="2">
                <strong>{result.lexicalCandidates}</strong> candidates
              </Text>
            </Flex>
            <Separator orientation="vertical" />
            <Text size="1" color="gray">
              fused with weighted RRF — rrfK <Code size="1">{result.rrfK}</Code>, denseWeight{' '}
              <Code size="1">{result.denseWeight}</Code>, lexicalWeight{' '}
              <Code size="1">{result.lexicalWeight}</Code>; each ranker pulled up to{' '}
              <Code size="1">{result.candidateK}</Code>, returning top{' '}
              <Code size="1">{result.topK}</Code>.
            </Text>
          </Flex>
          {result.reranked ? (
            <Flex align="center" gap="2" wrap="wrap">
              <Badge color="iris" variant="soft" size="1">
                reranked
              </Badge>
              <Text size="1" color="gray">
                fused candidates reordered by{' '}
                <Code size="1">{result.rerankModel ?? 'Voyage rerank'}</Code> — each hit shows its
                final rank with its pre-rerank fused rank.
              </Text>
            </Flex>
          ) : null}
        </Flex>
      </Card>

      <HitsTable hits={result.hits} reranked={result.reranked} />
    </Flex>
  )
}

function QueryEmbeddingPanel({
  embedding
}: {
  embedding: RetrievalQueryEmbedding
}): React.JSX.Element {
  return (
    <Card size="2">
      <Flex direction="column" gap="2">
        <Heading size="2">Query embedding</Heading>
        <Flex gap="4" wrap="wrap" align="center">
          <Text size="2" color="gray">
            dim{' '}
            <Code size="1" variant="ghost">
              {embedding.dim}
            </Code>
          </Text>
          <Text size="2" color="gray">
            L2 norm{' '}
            <Code size="1" variant="ghost">
              {embedding.norm.toFixed(4)}
            </Code>
          </Text>
        </Flex>
        <Box>
          <Text size="1" color="gray" mb="1" style={{ display: 'block' }}>
            first {embedding.preview.length} dimensions
          </Text>
          <Flex gap="1" wrap="wrap">
            {embedding.preview.map((v, i) => (
              <Code key={i} size="1" variant="soft" className="rl-embed-cell">
                {v >= 0 ? '+' : ''}
                {v.toFixed(4)}
              </Code>
            ))}
          </Flex>
        </Box>
      </Flex>
    </Card>
  )
}

function HitsTable({
  hits,
  reranked
}: {
  hits: RetrievalHit[]
  reranked: boolean
}): React.JSX.Element {
  if (hits.length === 0) {
    return (
      <Card size="2">
        <Text size="2" color="gray">
          No hits for this query against this index.
        </Text>
      </Card>
    )
  }

  return (
    <Box>
      <Heading size="2" mb="2">
        {reranked ? 'Reranked hits' : 'Fused hits'} ({hits.length})
      </Heading>
      <Flex direction="column" gap="3">
        {hits.map((hit) => (
          <HitCard key={hit.chunk.chunkId} hit={hit} reranked={reranked} />
        ))}
      </Flex>
    </Box>
  )
}

function HitCard({ hit, reranked }: { hit: RetrievalHit; reranked: boolean }): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const { chunk } = hit
  const isTruncatable = chunk.text.length > TEXT_PREVIEW_CHARS
  const shownText =
    expanded || !isTruncatable ? chunk.text : `${chunk.text.slice(0, TEXT_PREVIEW_CHARS)}…`

  return (
    <Card size="2">
      <Flex direction="column" gap="3">
        {/* Rank (+ pre-rerank fused rank when reordered) + scores + provenance */}
        <Flex align="center" justify="between" gap="3" wrap="wrap">
          <Flex align="center" gap="3" wrap="wrap">
            <Badge color="gray" variant="solid" size="2">
              #{hit.rank}
            </Badge>
            {reranked ? (
              <Flex align="center" gap="2">
                {rerankMovement(hit)}
                <Text size="1" color="gray">
                  fused #{hit.fusedRank}
                </Text>
              </Flex>
            ) : null}
            <Text size="2">
              fused{' '}
              <Code size="2" variant="soft">
                {hit.fusedScore.toFixed(4)}
              </Code>
            </Text>
            {reranked && hit.rerankScore != null ? (
              <Text size="2">
                rerank{' '}
                <Code size="2" variant="soft" color="iris">
                  {hit.rerankScore.toFixed(4)}
                </Code>
              </Text>
            ) : null}
            {provenanceBadge(hit)}
          </Flex>
          <Flex align="center" gap="2" wrap="wrap">
            {chunk.containsTable ? (
              <Badge color="cyan" variant="soft" size="1">
                <TableIcon width="12" height="12" /> table
              </Badge>
            ) : null}
            <Badge color="gray" variant="outline" size="1">
              {chunk.item || 'no item'}
            </Badge>
            <Text size="1" color="gray">
              {chunk.tokenCount} tok · chars {chunk.charStart}–{chunk.charEnd}
            </Text>
          </Flex>
        </Flex>

        {/* Per-ranker provenance: rank + raw score for each ranker side by side */}
        <Table.Root size="1" variant="surface" className="rl-ranker-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeaderCell>Ranker</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell align="right">Rank</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell align="right">Raw score</Table.ColumnHeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            <Table.Row>
              <Table.RowHeaderCell>
                <Badge color="indigo" variant="soft" size="1">
                  dense
                </Badge>
              </Table.RowHeaderCell>
              <Table.Cell align="right">{rank(hit.denseRank)}</Table.Cell>
              <Table.Cell align="right">{num(hit.denseScore, 4)}</Table.Cell>
            </Table.Row>
            <Table.Row>
              <Table.RowHeaderCell>
                <Badge color="amber" variant="soft" size="1">
                  lexical
                </Badge>
              </Table.RowHeaderCell>
              <Table.Cell align="right">{rank(hit.lexicalRank)}</Table.Cell>
              <Table.Cell align="right">{num(hit.lexicalScore, 4)}</Table.Cell>
            </Table.Row>
            {reranked ? (
              <Table.Row>
                <Table.RowHeaderCell>
                  <Badge color="iris" variant="soft" size="1">
                    rerank
                  </Badge>
                </Table.RowHeaderCell>
                <Table.Cell align="right">{rank(hit.rank)}</Table.Cell>
                <Table.Cell align="right">{num(hit.rerankScore, 4)}</Table.Cell>
              </Table.Row>
            ) : null}
          </Table.Body>
        </Table.Root>

        {/* Chunk location: section-path breadcrumb */}
        {chunk.sectionPath.length > 0 ? (
          <Flex align="center" gap="1" wrap="wrap">
            {chunk.sectionPath.map((seg, i) => (
              <Flex key={i} align="center" gap="1">
                {i > 0 ? (
                  <Text size="1" color="gray">
                    ›
                  </Text>
                ) : null}
                <Text size="1" color="gray">
                  {seg}
                </Text>
              </Flex>
            ))}
          </Flex>
        ) : null}

        {/* Chunk text (truncatable) */}
        <Box>
          <Text size="2" className="rl-chunk-text">
            {shownText}
          </Text>
          {isTruncatable ? (
            <Text
              size="1"
              color="indigo"
              ml="1"
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer', userSelect: 'none' }}
              onClick={() => setExpanded((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setExpanded((v) => !v)
                }
              }}
            >
              {expanded ? 'show less' : `show all (${chunk.text.length} chars)`}
            </Text>
          ) : null}
        </Box>
      </Flex>
    </Card>
  )
}
