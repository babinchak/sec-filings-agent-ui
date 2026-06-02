import { Badge, Card, Flex, Heading, Text } from '@radix-ui/themes'
import type { FinanceBenchRecord } from '@shared/ipc'
import { countBy } from './filtering'

function Breakdown({
  title,
  items
}: {
  title: string
  items: { label: string; count: number }[]
}): React.JSX.Element {
  return (
    <Flex direction="column" gap="2" minWidth="220px">
      <Text size="1" color="gray" weight="medium">
        {title}
      </Text>
      <Flex gap="1" wrap="wrap">
        {items.map((item) => (
          <Badge key={item.label} color="gray" variant="soft">
            {item.label}
            <Text size="1" weight="bold" ml="1">
              {item.count}
            </Text>
          </Badge>
        ))}
      </Flex>
    </Flex>
  )
}

export function SummaryStrip({ records }: { records: FinanceBenchRecord[] }): React.JSX.Element {
  const byType = countBy(records, (r) => r.question_type)
  const bySector = countBy(records, (r) => r.gics_sector)

  return (
    <Card>
      <Flex gap="6" wrap="wrap" align="start">
        <Flex direction="column" gap="1" minWidth="120px">
          <Text size="1" color="gray" weight="medium">
            Total questions
          </Text>
          <Heading size="6">{records.length}</Heading>
        </Flex>
        <Breakdown title="By question type" items={byType} />
        <Breakdown title="By sector" items={bySector} />
      </Flex>
    </Card>
  )
}
