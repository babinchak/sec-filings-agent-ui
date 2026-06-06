// The agent's final grounded answer, rendered prominently at the top of the
// transcript. The answer is Markdown text from the loop, rendered via <Markdown>
// (react-markdown + GFM → real tables, lists, headings, emphasis). Beneath it,
// the distinct filings the agent touched are listed as citation chips
// (company · form · fiscal period · accession) — the provenance anchors.

import { Badge, Card, Code, Flex, Heading, Text } from '@radix-ui/themes'
import { CheckCircledIcon } from '@radix-ui/react-icons'
import type { LiveFilingMeta } from '@shared/ipc'
import { Markdown } from './Markdown'

export interface AnswerCardProps {
  answer: string
  filings: LiveFilingMeta[]
}

export function AnswerCard({ answer, filings }: AnswerCardProps): React.JSX.Element {
  return (
    <Card size="3" className="agent-answer">
      <Flex direction="column" gap="3">
        <Flex align="center" gap="2">
          <CheckCircledIcon color="var(--grass-9)" />
          <Heading size="4">Answer</Heading>
        </Flex>

        {answer.trim().length > 0 ? (
          <Markdown>{answer}</Markdown>
        ) : (
          <Text size="3" color="gray">
            (the agent returned an empty answer)
          </Text>
        )}

        {filings.length > 0 ? (
          <Flex direction="column" gap="2">
            <Text size="1" color="gray" weight="medium">
              Citations
            </Text>
            <Flex gap="2" wrap="wrap">
              {filings.map((f) => (
                <Badge key={f.accessionNo} color="indigo" variant="soft" size="2">
                  <Flex align="center" gap="1" wrap="wrap">
                    <strong>{f.company}</strong>
                    <span>·</span>
                    <span>{f.form}</span>
                    {f.periodOfReport ? (
                      <>
                        <span>·</span>
                        <span>{f.periodOfReport}</span>
                      </>
                    ) : null}
                    <Code size="1" variant="ghost">
                      {f.accessionNo}
                    </Code>
                  </Flex>
                </Badge>
              ))}
            </Flex>
          </Flex>
        ) : null}
      </Flex>
    </Card>
  )
}
