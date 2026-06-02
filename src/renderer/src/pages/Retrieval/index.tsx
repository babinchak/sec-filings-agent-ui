// Retrieval Lab — our OWN hybrid retrieval stack, inspectable layer by layer.
// Build (ingest -> table-aware chunk -> Voyage embed -> persist) a per-filing
// index, then run a hybrid search whose dense (cosine) + lexical (BM25) rankers
// are fused with tunable weighted RRF. Unlike the reference engine, every layer
// is surfaced: the query embedding, the per-ranker candidate pools, and each
// hit's raw per-ranker rank + score. Routed at /retrieval.

import { useState } from 'react'
import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Code,
  Flex,
  Heading,
  Separator,
  Spinner,
  Text,
  TextField
} from '@radix-ui/themes'
import {
  CheckCircledIcon,
  InfoCircledIcon,
  MagicWandIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  UpdateIcon
} from '@radix-ui/react-icons'
import type { RetrievalBuildResult } from '@shared/ipc'
import { SidecarStatusStrip } from './SidecarStatusStrip'
import { RetrievalStatusStrip } from './RetrievalStatusStrip'
import { RetrievalTarget } from './RetrievalTarget'
import { FusionKnobs } from './FusionKnobs'
import { QueryStageControls } from './QueryStageControls'
import { QueryTransformPanel } from './QueryTransformPanel'
import { SearchResults } from './SearchResults'
import { JudgePanel } from './JudgePanel'
import {
  DEFAULT_KNOBS,
  DEFAULT_STAGES,
  toFilingRef,
  useBuildIndex,
  useDeleteIndex,
  useEmbedQuery,
  useJudge,
  useRetrievalStatus,
  useSearch,
  useSidecarStatus,
  useTransformQuery,
  type SearchKnobs,
  type SearchStages
} from './hooks'
import './retrieval.css'

export default function Retrieval(): React.JSX.Element {
  const [ticker, setTicker] = useState('AAPL')
  const [fiscalYear, setFiscalYear] = useState(2023)
  const [query, setQuery] = useState('')
  const [knobs, setKnobs] = useState<SearchKnobs>(DEFAULT_KNOBS)
  const [stages, setStages] = useState<SearchStages>(DEFAULT_STAGES)
  const filingRef = toFilingRef(ticker, fiscalYear)

  const sidecar = useSidecarStatus()
  const sidecarReady = sidecar.data?.state === 'ready'

  const env = useRetrievalStatus(sidecarReady)
  const voyageKeySet = env.data?.voyageKeySet ?? false
  const anthropicKeySet = env.data?.anthropicKeySet ?? false

  const build = useBuildIndex()
  const del = useDeleteIndex()
  const search = useSearch()
  const embed = useEmbedQuery()
  const transform = useTransformQuery()
  const judge = useJudge()

  const indexBuilt = env.data?.indexes.some(
    (ix) => ix.ticker === filingRef.ticker && ix.fiscalYear === filingRef.fiscalYear
  )

  const runBuild = (rebuild: boolean): void => {
    build.mutate({ ...filingRef, rebuild })
  }
  const runDelete = (): void => {
    del.mutate(filingRef)
  }
  // If the Anthropic key is missing, an LLM mode cannot run — fall back to raw
  // for the actual call (the control also disables those options).
  const effectiveQueryMode =
    !anthropicKeySet && stages.queryMode !== 'raw' ? 'raw' : stages.queryMode
  const effectiveStages: SearchStages = { ...stages, queryMode: effectiveQueryMode }

  const runSearch = (): void => {
    const q = query.trim()
    if (q.length === 0) return
    // Drop any prior judgment so a stale verdict isn't shown against fresh hits.
    judge.reset()
    search.mutate({ ref: filingRef, query: q, knobs, stages: effectiveStages })
  }
  const runEmbed = (): void => {
    const q = query.trim()
    if (q.length === 0) return
    embed.mutate(q)
  }
  const runTransformPreview = (): void => {
    const q = query.trim()
    if (q.length === 0 || stages.queryMode === 'raw') return
    transform.mutate({ query: q, mode: stages.queryMode })
  }

  const searchDisabled = !sidecarReady || search.isPending || query.trim().length === 0
  const previewDisabled =
    !sidecarReady ||
    transform.isPending ||
    query.trim().length === 0 ||
    stages.queryMode === 'raw' ||
    !anthropicKeySet

  return (
    <Flex direction="column" gap="5" style={{ maxWidth: 1100 }}>
      <Box>
        <Flex align="center" gap="3" wrap="wrap" mb="2">
          <Heading size="6">Retrieval Lab</Heading>
          <Badge color="indigo" variant="soft">
            hybrid · dense + BM25 · RRF
          </Badge>
        </Flex>
        <Text color="gray" size="2">
          Build a per-filing index (ingest &rarr; table-aware chunk &rarr; Voyage embed &rarr;
          persist), then run a hybrid search whose dense and lexical rankers are fused with tunable
          weighted reciprocal-rank fusion. Every layer is inspectable: the query embedding, each
          ranker&apos;s candidate pool, and per-hit raw scores.
        </Text>
      </Box>

      <SidecarStatusStrip status={sidecar.data} isLoading={sidecar.isLoading} />

      {env.isError ? (
        <Callout.Root color="red" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>Failed to load the retrieval environment: {env.error.message}</Callout.Text>
        </Callout.Root>
      ) : null}

      <RetrievalStatusStrip
        status={env.data}
        isLoading={env.isLoading}
        sidecarReady={sidecarReady}
      />

      <RetrievalTarget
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
            Start the Python sidecar above to build indexes and run searches. The first time, run{' '}
            <Code>uv sync</Code> in the <Code>sidecar/</Code> folder to provision its virtualenv.
          </Callout.Text>
        </Callout.Root>
      ) : null}

      {/* --- Build / rebuild / delete --- */}
      <Card size="2">
        <Flex direction="column" gap="3">
          <Heading size="4">Index</Heading>
          <Text size="2" color="gray">
            Build the index for <strong>{filingRef.ticker}</strong> FY{fiscalYear}{' '}
            {filingRef.form}. Rebuild re-ingests and re-embeds from scratch.
          </Text>

          {!voyageKeySet && sidecarReady ? (
            <Callout.Root color="amber" variant="soft">
              <Callout.Icon>
                <InfoCircledIcon />
              </Callout.Icon>
              <Callout.Text>
                Building needs the Voyage key (set it in Settings and restart the sidecar).
              </Callout.Text>
            </Callout.Root>
          ) : null}

          <Flex gap="3" wrap="wrap" align="center">
            <Button
              size="2"
              variant="solid"
              disabled={!sidecarReady || build.isPending}
              onClick={() => runBuild(false)}
            >
              {build.isPending ? <Spinner size="1" /> : <UpdateIcon />}{' '}
              {indexBuilt ? 'Build (skip if exists)' : 'Build index'}
            </Button>
            <Button
              size="2"
              variant="soft"
              disabled={!sidecarReady || build.isPending}
              onClick={() => runBuild(true)}
            >
              {build.isPending ? <Spinner size="1" /> : <UpdateIcon />} Rebuild
            </Button>
            <Button
              size="2"
              variant="soft"
              color="red"
              disabled={!sidecarReady || del.isPending || !indexBuilt}
              onClick={runDelete}
            >
              {del.isPending ? <Spinner size="1" /> : <TrashIcon />} Delete
            </Button>
            {indexBuilt ? (
              <Badge color="green" variant="soft">
                index exists
              </Badge>
            ) : sidecarReady ? (
              <Badge color="gray" variant="soft">
                not built
              </Badge>
            ) : null}
          </Flex>

          {build.isError ? (
            <Text size="1" color="red">
              {build.error.message}
            </Text>
          ) : null}
          {del.isError ? (
            <Text size="1" color="red">
              {del.error.message}
            </Text>
          ) : null}
          {del.isSuccess ? (
            <Text size="1" color="gray">
              {del.data.deleted ? 'Index deleted.' : 'No index to delete.'}
            </Text>
          ) : null}

          {build.isSuccess ? <BuildResultPanel result={build.data} /> : null}
        </Flex>
      </Card>

      {/* --- Query + knobs --- */}
      <Card size="2">
        <Flex direction="column" gap="3">
          <Heading size="4">Search</Heading>
          <Flex gap="3" align="end" wrap="wrap">
            <label style={{ flexGrow: 1, minWidth: 280 }}>
              <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
                Query
              </Text>
              <TextField.Root
                size="2"
                value={query}
                placeholder="e.g. risks related to supply chain concentration"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !searchDisabled) runSearch()
                }}
              >
                <TextField.Slot>
                  <MagnifyingGlassIcon />
                </TextField.Slot>
              </TextField.Root>
            </label>
          </Flex>

          <QueryStageControls
            stages={stages}
            onChange={setStages}
            anthropicKeySet={anthropicKeySet}
            rerankModel={env.data?.rerankModel}
            transformModel={env.data?.transformModel}
            disabled={!sidecarReady}
          />

          <FusionKnobs knobs={knobs} onChange={setKnobs} disabled={!sidecarReady} />

          <Flex gap="3" align="center" wrap="wrap">
            <Button size="2" variant="solid" disabled={searchDisabled} onClick={runSearch}>
              {search.isPending ? <Spinner size="1" /> : <MagnifyingGlassIcon />} Search
            </Button>
            <Button
              size="2"
              variant="soft"
              disabled={previewDisabled}
              onClick={runTransformPreview}
            >
              {transform.isPending ? <Spinner size="1" /> : <MagicWandIcon />} Preview transform
            </Button>
            <Button
              size="2"
              variant="soft"
              disabled={!sidecarReady || embed.isPending || query.trim().length === 0}
              onClick={runEmbed}
            >
              {embed.isPending ? <Spinner size="1" /> : <InfoCircledIcon />} Inspect query embedding
            </Button>
            <Button
              size="2"
              variant="ghost"
              disabled={
                knobs.topK === DEFAULT_KNOBS.topK &&
                knobs.candidateK === DEFAULT_KNOBS.candidateK &&
                knobs.rrfK === DEFAULT_KNOBS.rrfK &&
                knobs.denseWeight === DEFAULT_KNOBS.denseWeight &&
                knobs.lexicalWeight === DEFAULT_KNOBS.lexicalWeight &&
                stages.queryMode === DEFAULT_STAGES.queryMode &&
                stages.rerank === DEFAULT_STAGES.rerank
              }
              onClick={() => {
                setKnobs(DEFAULT_KNOBS)
                setStages(DEFAULT_STAGES)
              }}
            >
              Reset knobs
            </Button>
            {sidecarReady && !indexBuilt ? (
              <Text size="1" color="amber">
                no index for this filing yet — build one above first
              </Text>
            ) : null}
            {stages.queryMode !== 'raw' && !anthropicKeySet ? (
              <Text size="1" color="amber">
                {stages.queryMode === 'hyde' ? 'HyDE' : 'Rewrite'} needs the Anthropic key — search
                will run raw
              </Text>
            ) : null}
          </Flex>

          {transform.isError ? (
            <Text size="1" color="red">
              {transform.error.message}
            </Text>
          ) : null}

          {transform.isSuccess ? <QueryTransformPanel transform={transform.data} title="Preview" /> : null}

          {search.isError ? (
            <Callout.Root color="red" variant="soft">
              <Callout.Icon>
                <InfoCircledIcon />
              </Callout.Icon>
              <Callout.Text>{search.error.message}</Callout.Text>
            </Callout.Root>
          ) : null}

          {embed.isError ? (
            <Text size="1" color="red">
              {embed.error.message}
            </Text>
          ) : null}

          {embed.isSuccess ? (
            <Callout.Root color="indigo" variant="soft">
              <Callout.Icon>
                <CheckCircledIcon />
              </Callout.Icon>
              <Callout.Text>
                Query embedded — dim <Code size="1">{embed.data.dim}</Code>, L2 norm{' '}
                <Code size="1">{embed.data.norm.toFixed(4)}</Code>, preview [
                {embed.data.preview.map((v) => v.toFixed(3)).join(', ')}]
              </Callout.Text>
            </Callout.Root>
          ) : null}
        </Flex>
      </Card>

      {search.isPending ? (
        <Flex align="center" gap="2">
          <Spinner size="2" />
          <Text size="2" color="gray">
            running hybrid search…
          </Text>
        </Flex>
      ) : null}

      {search.isSuccess ? (
        <>
          <Separator size="4" />
          <SearchResults result={search.data} />

          {/* --- LLM-as-judge inspection overlay --- */}
          <Flex direction="column" gap="3">
            <Flex gap="3" align="center" wrap="wrap">
              <Button
                size="2"
                variant="soft"
                disabled={!sidecarReady || judge.isPending || !anthropicKeySet}
                onClick={() => judge.mutate({ result: search.data })}
              >
                {judge.isPending ? <Spinner size="1" /> : <MagnifyingGlassIcon />} Judge results
              </Button>
              {!anthropicKeySet ? (
                <Text size="1" color="amber">
                  Judging needs the Anthropic key (set it in Settings).
                </Text>
              ) : null}
            </Flex>

            {judge.isError ? (
              <Text size="1" color="red">
                {judge.error.message}
              </Text>
            ) : null}

            {judge.isSuccess ? <JudgePanel judgment={judge.data} /> : null}
          </Flex>
        </>
      ) : null}
    </Flex>
  )
}

function BuildResultPanel({ result }: { result: RetrievalBuildResult }): React.JSX.Element {
  const { index } = result
  return (
    <Card size="1" variant="surface">
      <Flex direction="column" gap="2">
        <Flex align="center" gap="2" wrap="wrap">
          <CheckCircledIcon color="var(--grass-9)" />
          <Text size="2" weight="medium">
            {result.rebuilt ? 'Rebuilt' : 'Built'} {index.ticker} FY{index.fiscalYear} {index.form}
          </Text>
          {index.company ? (
            <Text size="1" color="gray">
              {index.company}
            </Text>
          ) : null}
          {index.accessionNo ? (
            <Code size="1" variant="ghost">
              {index.accessionNo}
            </Code>
          ) : null}
        </Flex>
        <Flex gap="4" wrap="wrap">
          <Text size="2">
            <strong>{index.chunkCount}</strong> chunks
          </Text>
          <Text size="2" color="gray">
            <strong>{index.tableChunkCount}</strong> table chunks
          </Text>
          <Text size="2" color="gray">
            {index.embedModel} · {index.embedDim}d
          </Text>
        </Flex>
        <Flex gap="4" wrap="wrap">
          <Text size="1" color="gray">
            ingest <Code size="1">{result.ingestMs} ms</Code>
          </Text>
          <Text size="1" color="gray">
            chunk <Code size="1">{result.chunkMs} ms</Code>
          </Text>
          <Text size="1" color="gray">
            embed <Code size="1">{result.embedMs} ms</Code>
          </Text>
        </Flex>
      </Flex>
    </Card>
  )
}
