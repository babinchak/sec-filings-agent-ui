// The query-time stage controls layered on top of the fusion knobs:
//   1. a query-mode Select — Raw | Rewrite | HyDE — choosing how the raw query
//      is transformed by an LLM before retrieval (a Select rather than a
//      SegmentedControl so the LLM modes can be individually disabled when the
//      Anthropic key is missing), and
//   2. a Rerank Switch — when on, the fused candidates are reordered by Voyage's
//      rerank model (shown from the env status).
// Rewrite / HyDE both need the Anthropic key; when it is missing those options
// are disabled and a hint is surfaced. Pure presentation — the stage state is
// lifted in index.tsx; defaults come from DEFAULT_STAGES (raw / off).

import { Badge, Flex, Select, Switch, Text, Tooltip } from '@radix-ui/themes'
import type { RetrievalQueryMode } from '@shared/ipc'
import type { SearchStages } from './hooks'

const MODE_HINT: Record<RetrievalQueryMode, string> = {
  raw: 'Embed and BM25 the query verbatim — no LLM in the loop.',
  rewrite: 'An LLM rewrites the query for retrieval; both rankers use the rewrite.',
  hyde: 'An LLM drafts a hypothetical answer document; only the dense ranker embeds it (lexical still uses the query).'
}

export interface QueryStageControlsProps {
  stages: SearchStages
  onChange: (stages: SearchStages) => void
  /** Whether ANTHROPIC_API_KEY is set — gates the rewrite / HyDE modes. */
  anthropicKeySet: boolean
  /** The default Voyage rerank model, shown next to the toggle. */
  rerankModel: string | undefined
  /** The Anthropic model used for the transform, shown next to the modes. */
  transformModel: string | undefined
  disabled?: boolean
}

export function QueryStageControls({
  stages,
  onChange,
  anthropicKeySet,
  rerankModel,
  transformModel,
  disabled
}: QueryStageControlsProps): React.JSX.Element {
  const llmDisabled = disabled || !anthropicKeySet

  return (
    <Flex gap="5" wrap="wrap" align="start">
      <Flex direction="column" gap="1">
        <Flex align="center" gap="2">
          <Text size="1" color="gray" weight="medium">
            Query mode
          </Text>
          {transformModel ? (
            <Tooltip content="The Anthropic model used for rewrite / HyDE.">
              <Badge color="gray" variant="soft" size="1" style={{ cursor: 'help' }}>
                {transformModel}
              </Badge>
            </Tooltip>
          ) : null}
        </Flex>
        <Select.Root
          size="2"
          value={stages.queryMode}
          disabled={disabled}
          onValueChange={(v: string) => onChange({ ...stages, queryMode: v as RetrievalQueryMode })}
        >
          <Select.Trigger style={{ minWidth: 130 }} />
          <Select.Content>
            <Select.Item value="raw">Raw</Select.Item>
            <Select.Item value="rewrite" disabled={llmDisabled}>
              Rewrite
            </Select.Item>
            <Select.Item value="hyde" disabled={llmDisabled}>
              HyDE
            </Select.Item>
          </Select.Content>
        </Select.Root>
        <Text size="1" color="gray" style={{ maxWidth: 320 }}>
          {anthropicKeySet || stages.queryMode === 'raw'
            ? MODE_HINT[stages.queryMode]
            : 'Rewrite / HyDE need the Anthropic key (set it in Settings).'}
        </Text>
      </Flex>

      <Flex direction="column" gap="1">
        <Text size="1" color="gray" weight="medium">
          Rerank
        </Text>
        <Flex align="center" gap="2" style={{ minHeight: 'var(--space-6)' }}>
          <Tooltip content="Run a Voyage rerank pass over the fused candidates, reordering by relevance.">
            <Text as="label" size="2">
              <Flex align="center" gap="2">
                <Switch
                  size="2"
                  checked={stages.rerank}
                  disabled={disabled}
                  onCheckedChange={(checked) => onChange({ ...stages, rerank: checked })}
                />
                {stages.rerank && rerankModel ? (
                  <Badge color="iris" variant="soft" size="1">
                    {rerankModel}
                  </Badge>
                ) : (
                  <Text size="1" color="gray">
                    off
                  </Text>
                )}
              </Flex>
            </Text>
          </Tooltip>
        </Flex>
      </Flex>
    </Flex>
  )
}
