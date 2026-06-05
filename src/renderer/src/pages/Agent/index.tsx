// Agent — the marquee page. Ask a finance question and watch the e2e agent loop
// resolve a filing, walk the progressive table ladder, query XBRL, search the
// prose, and do deterministic math to produce a grounded answer — with every
// reasoning step and tool call shown. The loop runs inside the Python sidecar
// (an Anthropic tool-use loop over the curated agent tools); this page just
// composes the request, fires window.api.agent.ask, and renders the transcript.
// Routed at /agent.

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
  Select,
  Separator,
  Spinner,
  Text,
  TextArea,
  TextField
} from '@radix-ui/themes'
import {
  CrossCircledIcon,
  ExclamationTriangleIcon,
  InfoCircledIcon,
  PaperPlaneIcon
} from '@radix-ui/react-icons'
import type { AgentAskRequest } from '@shared/ipc'
import { SidecarStatusStrip } from '../EdgarTools/SidecarStatusStrip'
import { TickerField } from '../ToolBench/TickerField'
import { Transcript } from './Transcript'
import {
  useAgentStatus,
  useAskAgent,
  useRefetchAgentStatusOnReady,
  useSidecarStatus
} from './hooks'
import './agent.css'

const FORMS = ['10-K', '10-Q', '8-K', '20-F']

export default function Agent(): React.JSX.Element {
  const [question, setQuestion] = useState('')
  const [ticker, setTicker] = useState('')
  const [fiscalYear, setFiscalYear] = useState<number>(Number.NaN)
  const [form, setForm] = useState('10-K')

  const sidecar = useSidecarStatus()
  const sidecarReady = sidecar.data?.state === 'ready'

  // Clear the Anthropic-key gate promptly after a key-add + sidecar restart.
  useRefetchAgentStatusOnReady(sidecarReady)

  const env = useAgentStatus(sidecarReady)
  const anthropicKeySet = env.data?.anthropicKeySet ?? false
  const voyageKeySet = env.data?.voyageKeySet ?? false

  const ask = useAskAgent()

  // The run is blocked until the sidecar is up AND the Anthropic key is set
  // (the key gates the whole loop). The env query only resolves once ready.
  const blocked = !sidecarReady || (env.isSuccess && !anthropicKeySet)
  const askDisabled = blocked || ask.isPending || question.trim().length === 0

  const runAsk = (): void => {
    const q = question.trim()
    if (q.length === 0 || blocked || ask.isPending) return
    // Build the request, OMITTING any empty hint field — an empty ticker is
    // allowed; the agent resolves the filing itself.
    const req: AgentAskRequest = { question: q }
    const t = ticker.trim().toUpperCase()
    if (t.length > 0) {
      req.ticker = t
      if (Number.isFinite(fiscalYear)) req.fiscalYear = fiscalYear
      if (form.length > 0) req.form = form
    }
    ask.mutate(req)
  }

  return (
    <Flex direction="column" gap="5" style={{ maxWidth: 1100 }}>
      <Box>
        <Flex align="center" gap="3" wrap="wrap" mb="2">
          <Heading size="6">Agent</Heading>
          <Badge color="indigo" variant="soft">
            e2e finance agent
          </Badge>
        </Flex>
        <Text color="gray" size="2">
          Ask a finance question; the agent resolves a filing, walks the table ladder, queries XBRL,
          searches the prose, and does deterministic math — every step shown.
        </Text>
      </Box>

      <SidecarStatusStrip status={sidecar.data} isLoading={sidecar.isLoading} />

      {!sidecarReady ? (
        <Callout.Root color="blue" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            The agent loop runs inside the Python sidecar — start it above. The first time, run{' '}
            <Code>uv sync</Code> in the <Code>sidecar/</Code> folder to provision its virtualenv.
          </Callout.Text>
        </Callout.Root>
      ) : null}

      {env.isError ? (
        <Callout.Root color="red" variant="soft">
          <Callout.Icon>
            <CrossCircledIcon />
          </Callout.Icon>
          <Callout.Text>Failed to load the agent environment: {env.error.message}</Callout.Text>
        </Callout.Root>
      ) : null}

      {sidecarReady && env.isSuccess && !anthropicKeySet ? (
        <Callout.Root color="amber" variant="soft">
          <Callout.Icon>
            <ExclamationTriangleIcon />
          </Callout.Icon>
          <Callout.Text>
            <strong>ANTHROPIC_API_KEY is not set.</strong> The agent loop is an Anthropic tool-use
            loop and cannot run without it. Add the key in <strong>Settings</strong> and restart the
            sidecar to enable the run.
          </Callout.Text>
        </Callout.Root>
      ) : null}

      {sidecarReady && env.isSuccess && anthropicKeySet && !voyageKeySet ? (
        <Callout.Root color="gray" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>
            VOYAGE_API_KEY is not set, so the prose-search tool (<Code>search_filing</Code>) is
            unavailable. The agent still works via the table ladder and XBRL.
          </Callout.Text>
        </Callout.Root>
      ) : null}

      <Card size="2">
        <Flex direction="column" gap="3">
          <Heading size="4">Question</Heading>
          <TextArea
            size="2"
            value={question}
            placeholder="e.g. What was Apple's net profit margin in fiscal 2023, and how did it change from 2022?"
            rows={3}
            disabled={blocked}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              // Cmd/Ctrl+Enter submits; plain Enter inserts a newline.
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !askDisabled) {
                e.preventDefault()
                runAsk()
              }
            }}
          />

          {/* Optional filing hint — all fields optional; empty ticker is allowed. */}
          <Box>
            <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
              Filing hint (optional — leave blank to let the agent resolve it)
            </Text>
            <Flex align="end" gap="4" wrap="wrap">
              <Flex direction="column" gap="1">
                <Text size="1" color="gray">
                  Ticker
                </Text>
                <TickerField value={ticker} onChange={setTicker} />
              </Flex>
              <Flex direction="column" gap="1">
                <Text size="1" color="gray">
                  Fiscal year
                </Text>
                <TextField.Root
                  size="2"
                  type="number"
                  value={Number.isFinite(fiscalYear) ? String(fiscalYear) : ''}
                  style={{ width: 110 }}
                  placeholder="2023"
                  disabled={blocked}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const raw = e.target.value.trim()
                    if (raw === '') {
                      setFiscalYear(Number.NaN)
                      return
                    }
                    const next = Number(raw)
                    if (Number.isFinite(next)) setFiscalYear(Math.trunc(next))
                  }}
                />
              </Flex>
              <Flex direction="column" gap="1">
                <Text size="1" color="gray">
                  Form
                </Text>
                <Select.Root value={form} onValueChange={setForm} disabled={blocked}>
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
            </Flex>
          </Box>

          <Flex gap="3" align="center" wrap="wrap">
            <Button size="2" variant="solid" disabled={askDisabled} onClick={runAsk}>
              {ask.isPending ? <Spinner size="1" /> : <PaperPlaneIcon />} Ask
            </Button>
            {env.data ? (
              <Text size="1" color="gray">
                model{' '}
                <Code size="1" variant="ghost">
                  {env.data.model}
                </Code>{' '}
                · up to {env.data.maxRounds} rounds
              </Text>
            ) : null}
          </Flex>
        </Flex>
      </Card>

      {ask.isPending ? (
        <Flex align="center" gap="2">
          <Spinner size="2" />
          <Text size="2" color="gray">
            Thinking… (this can take 30-60s)
          </Text>
        </Flex>
      ) : null}

      {ask.isError ? (
        <Callout.Root color="red" variant="soft">
          <Callout.Icon>
            <CrossCircledIcon />
          </Callout.Icon>
          <Callout.Text>{ask.error.message}</Callout.Text>
        </Callout.Root>
      ) : null}

      {ask.isSuccess ? (
        <>
          <Separator size="4" />
          <Transcript run={ask.data} />
        </>
      ) : null}
    </Flex>
  )
}
