import {
  Badge,
  Box,
  Code,
  Dialog,
  Flex,
  IconButton,
  Link,
  ScrollArea,
  Separator,
  Text
} from '@radix-ui/themes'
import { CheckCircledIcon, Cross2Icon } from '@radix-ui/react-icons'
import type { FinanceBenchEvidence, FinanceBenchRecord } from '@shared/ipc'
import { useCuratedDetail } from './hooks'
import '../../components/detail-sheet.css'

function Field({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Flex direction="column" gap="1">
      <Text size="1" color="gray" weight="medium">
        {label}
      </Text>
      {children}
    </Flex>
  )
}

function EvidenceBlock({
  evidence,
  index
}: {
  evidence: FinanceBenchEvidence
  index: number
}): React.JSX.Element {
  return (
    <Flex direction="column" gap="2">
      <Flex align="center" gap="2">
        <Text size="2" weight="medium">
          Evidence {index + 1}
        </Text>
        <Badge color="gray" variant="soft">
          page {evidence.evidence_page_num + 1}
        </Badge>
      </Flex>
      <Box
        p="3"
        style={{
          background: 'var(--gray-2)',
          borderRadius: 'var(--radius-3)',
          overflowX: 'auto'
        }}
      >
        <Code variant="ghost" size="1" style={{ whiteSpace: 'pre-wrap', display: 'block' }}>
          {evidence.evidence_text}
        </Code>
      </Box>
    </Flex>
  )
}

export function DetailSheet({
  record,
  curated,
  open,
  onOpenChange
}: {
  record: FinanceBenchRecord | null
  curated: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const detail = useCuratedDetail(record?.financebench_id ?? null, curated && open)
  const curatedData = detail.data ?? null

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="detail-sheet" aria-describedby={undefined}>
        <Flex direction="column" height="100%">
          <Flex justify="between" align="center" mb="3">
            <Dialog.Title mb="0">{record?.company ?? 'Question'} detail</Dialog.Title>
            <Dialog.Close>
              <IconButton variant="ghost" color="gray" aria-label="Close">
                <Cross2Icon />
              </IconButton>
            </Dialog.Close>
          </Flex>
          <ScrollArea type="auto" scrollbars="vertical" style={{ flex: 1 }}>
            {record && (
              <Flex direction="column" gap="4" pr="4">
                <Flex gap="2" wrap="wrap">
                  <Badge color="indigo" variant="soft">
                    {record.question_type}
                  </Badge>
                  {record.gics_sector && (
                    <Badge color="gray" variant="soft">
                      {record.gics_sector}
                    </Badge>
                  )}
                  {curated && (
                    <Badge color="green" variant="soft" radius="full">
                      <CheckCircledIcon /> in corpus
                    </Badge>
                  )}
                </Flex>

                <Field label="Question">
                  <Text size="2">{record.question}</Text>
                </Field>

                <Field label="Gold answer">
                  <Text size="2" weight="medium">
                    {record.answer}
                  </Text>
                </Field>

                {record.question_reasoning && (
                  <Field label="Reasoning type">
                    <Text size="2">{record.question_reasoning}</Text>
                  </Field>
                )}

                {record.justification && (
                  <Field label="Justification">
                    <Text size="2">{record.justification}</Text>
                  </Field>
                )}

                <Separator size="4" />

                <Field label="Document">
                  <Flex direction="column" gap="1">
                    <Text size="2">{record.doc_name}</Text>
                    <Flex gap="2" wrap="wrap">
                      {record.doc_type && (
                        <Badge color="gray" variant="soft">
                          {record.doc_type}
                        </Badge>
                      )}
                      {record.doc_period !== null && (
                        <Badge color="gray" variant="soft">
                          FY {record.doc_period}
                        </Badge>
                      )}
                    </Flex>
                    {record.doc_link && (
                      <Link href={record.doc_link} target="_blank" rel="noreferrer" size="2">
                        Open source filing (PDF)
                      </Link>
                    )}
                  </Flex>
                </Field>

                <Separator size="4" />

                {record.evidence.length > 0 ? (
                  <Field label={`Evidence (${record.evidence.length})`}>
                    <Flex direction="column" gap="3">
                      {record.evidence.map((ev, i) => (
                        <EvidenceBlock key={i} evidence={ev} index={i} />
                      ))}
                    </Flex>
                  </Field>
                ) : (
                  <Text size="2" color="gray">
                    No evidence recorded for this question.
                  </Text>
                )}

                {curated && curatedData && (
                  <>
                    <Separator size="4" />
                    <Field label="In our curated eval set">
                      <Flex direction="column" gap="3">
                        <Flex gap="2" wrap="wrap" align="center">
                          {curatedData.failureMode && (
                            <Badge color="amber" variant="soft">
                              failure mode: {curatedData.failureMode}
                            </Badge>
                          )}
                          {curatedData.ticker && (
                            <Badge color="gray" variant="soft">
                              {curatedData.ticker}
                            </Badge>
                          )}
                          {curatedData.fiscalYear !== null && (
                            <Badge color="gray" variant="soft">
                              FY {curatedData.fiscalYear}
                            </Badge>
                          )}
                        </Flex>
                        {curatedData.goldEvidence && (
                          <Flex direction="column" gap="2">
                            <Text size="2" weight="medium">
                              Curated gold evidence
                            </Text>
                            <Box
                              p="3"
                              style={{
                                background: 'var(--gray-2)',
                                borderRadius: 'var(--radius-3)',
                                overflowX: 'auto'
                              }}
                            >
                              <Code
                                variant="ghost"
                                size="1"
                                style={{ whiteSpace: 'pre-wrap', display: 'block' }}
                              >
                                {curatedData.goldEvidence}
                              </Code>
                            </Box>
                          </Flex>
                        )}
                      </Flex>
                    </Field>
                  </>
                )}

                <Text size="1" color="gray">
                  ID: {record.financebench_id}
                </Text>
              </Flex>
            )}
          </ScrollArea>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
