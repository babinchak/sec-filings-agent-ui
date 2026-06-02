// Renders a RetrievalJudgment — the LLM-as-judge inspection overlay for a
// search result — so the verdict is legible alongside the hits it grades:
//   - an overall answerability badge + prose summary of how well the returned
//     chunks line up with the query, and what (if anything) is missing,
//   - when a transform ran, the judge's read on how good the rewrite / HyDE was
//     (quality + comment),
//   - per-hit relevance grades aligned to the results table by rank + chunkId.
// The judge reasons over chunk TEXT only (retrieval scores withheld), so this is
// APPARENT RELEVANCE + ANSWERABILITY, not factual correctness — a caveat Callout
// keeps the user from over-trusting it. The "Copy as Markdown" button hands the
// full verdict to a reader / LLM. Presentational only: the parent owns fetching.

import { useState } from 'react'
import { Badge, Box, Button, Callout, Card, Code, Flex, Heading, Separator, Text } from '@radix-ui/themes'
import {
  CheckIcon,
  ClipboardIcon,
  InfoCircledIcon,
  MagnifyingGlassIcon
} from '@radix-ui/react-icons'
import type {
  JudgeAnswerability,
  JudgeGrade,
  JudgeTransformQuality,
  RetrievalJudgment,
  RetrievalTransformJudgment
} from '@shared/ipc'

const ANSWERABLE_COLOR: Record<JudgeAnswerability, 'grass' | 'amber' | 'tomato'> = {
  yes: 'grass',
  partial: 'amber',
  no: 'tomato'
}

const GRADE_COLOR: Record<JudgeGrade, 'grass' | 'amber' | 'tomato'> = {
  relevant: 'grass',
  partial: 'amber',
  off_topic: 'tomato'
}

const QUALITY_COLOR: Record<JudgeTransformQuality, 'grass' | 'amber' | 'tomato'> = {
  good: 'grass',
  fair: 'amber',
  poor: 'tomato'
}

const TRANSFORM_MODE_LABEL: Record<RetrievalTransformJudgment['mode'], string> = {
  rewrite: 'Rewrite',
  hyde: 'HyDE'
}

export function JudgePanel({ judgment }: { judgment: RetrievalJudgment }): React.JSX.Element {
  const [copied, setCopied] = useState(false)

  const onCopy = (): void => {
    void navigator.clipboard.writeText(judgment.markdown)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Card size="2">
      <Flex direction="column" gap="3">
        <Flex align="center" justify="between" gap="3" wrap="wrap">
          <Flex align="center" gap="2" wrap="wrap">
            <MagnifyingGlassIcon />
            <Heading size="2">LLM judge</Heading>
            <Badge color={ANSWERABLE_COLOR[judgment.answerable]} variant="soft" size="1">
              answerable: {judgment.answerable}
            </Badge>
            <Badge color="gray" variant="soft" size="1">
              {judgment.model}
            </Badge>
          </Flex>
          <Button variant="soft" size="1" onClick={onCopy}>
            {copied ? <CheckIcon /> : <ClipboardIcon />} {copied ? 'Copied' : 'Copy as Markdown'}
          </Button>
        </Flex>

        {/* Overall prose assessment. */}
        <Text size="2" className="rl-judge-summary">
          {judgment.summary}
        </Text>

        {judgment.missing ? (
          <Text size="1" color="gray">
            <Text weight="medium">Missing: </Text>
            {judgment.missing}
          </Text>
        ) : null}

        {/* The transform read — "how well the rewrite / HyDE was written". */}
        {judgment.transform ? (
          <Card size="1" variant="surface">
            <Flex direction="column" gap="2">
              <Flex align="center" gap="2" wrap="wrap">
                <Badge color="iris" variant="soft" size="1">
                  {TRANSFORM_MODE_LABEL[judgment.transform.mode]}
                </Badge>
                <Badge
                  color={QUALITY_COLOR[judgment.transform.quality]}
                  variant="soft"
                  size="1"
                >
                  {judgment.transform.quality}
                </Badge>
                <Text size="1" color="gray" weight="medium">
                  transform quality
                </Text>
              </Flex>
              <Text size="2">{judgment.transform.comment}</Text>
            </Flex>
          </Card>
        ) : null}

        <Separator size="4" />

        {/* Per-hit relevance — aligned to the results table by rank + chunkId. */}
        <Box>
          <Text size="1" color="gray" weight="medium" mb="2" style={{ display: 'block' }}>
            Per-hit relevance
          </Text>
          <Flex direction="column" gap="2">
            {judgment.hits.map((hit) => (
              <Flex key={hit.chunkId} align="start" gap="2" wrap="wrap">
                <Badge color={GRADE_COLOR[hit.grade]} variant="soft" size="1">
                  {hit.grade.replace(/_/g, ' ')}
                </Badge>
                <Text size="1" color="gray">
                  #{hit.rank}
                </Text>
                <Code size="1" variant="soft">
                  {hit.chunkId.slice(0, 8)}
                </Code>
                <Text size="1" className="rl-judge-reason">
                  {hit.reason}
                </Text>
              </Flex>
            ))}
          </Flex>
        </Box>

        {/* Honesty note — apparent relevance, not ground-truth correctness. */}
        <Callout.Root color="gray" variant="soft">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Callout.Text>{judgment.caveat}</Callout.Text>
        </Callout.Root>
      </Flex>
    </Card>
  )
}
