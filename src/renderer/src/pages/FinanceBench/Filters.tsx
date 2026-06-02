import { Flex, SegmentedControl, Select, Text, TextField } from '@radix-ui/themes'
import { MagnifyingGlassIcon } from '@radix-ui/react-icons'
import type { FinanceBenchRecord } from '@shared/ipc'
import {
  ALL,
  companyOptions,
  questionTypeOptions,
  sectorOptions,
  type FilterState
} from './filtering'

function FilterSelect({
  label,
  placeholder,
  value,
  options,
  onChange
}: {
  label: string
  placeholder: string
  value: string
  options: string[]
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <Flex direction="column" gap="1" minWidth="200px">
      <Text size="1" color="gray" weight="medium">
        {label}
      </Text>
      <Select.Root value={value} onValueChange={onChange}>
        <Select.Trigger placeholder={placeholder} />
        <Select.Content>
          <Select.Item value={ALL}>{placeholder}</Select.Item>
          {options.map((opt) => (
            <Select.Item key={opt} value={opt}>
              {opt}
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    </Flex>
  )
}

export function Filters({
  records,
  filters,
  onChange
}: {
  records: FinanceBenchRecord[]
  filters: FilterState
  onChange: (next: FilterState) => void
}): React.JSX.Element {
  const types = questionTypeOptions(records)

  return (
    <Flex gap="4" wrap="wrap" align="end">
      <FilterSelect
        label="Company"
        placeholder="All companies"
        value={filters.company}
        options={companyOptions(records)}
        onChange={(company) => onChange({ ...filters, company })}
      />
      <FilterSelect
        label="Sector"
        placeholder="All sectors"
        value={filters.sector}
        options={sectorOptions(records)}
        onChange={(sector) => onChange({ ...filters, sector })}
      />
      <Flex direction="column" gap="1">
        <Text size="1" color="gray" weight="medium">
          Question type
        </Text>
        <SegmentedControl.Root
          value={filters.questionType}
          onValueChange={(questionType) => onChange({ ...filters, questionType })}
          size="2"
        >
          <SegmentedControl.Item value={ALL}>All</SegmentedControl.Item>
          {types.map((t) => (
            <SegmentedControl.Item key={t} value={t}>
              {t}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
      </Flex>
      <Flex direction="column" gap="1" flexGrow="1" minWidth="240px">
        <Text size="1" color="gray" weight="medium">
          Search question text
        </Text>
        <TextField.Root
          size="2"
          placeholder="Search questions…"
          value={filters.search}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onChange({ ...filters, search: e.target.value })
          }
        >
          <TextField.Slot>
            <MagnifyingGlassIcon height="16" width="16" />
          </TextField.Slot>
        </TextField.Root>
      </Flex>
    </Flex>
  )
}
