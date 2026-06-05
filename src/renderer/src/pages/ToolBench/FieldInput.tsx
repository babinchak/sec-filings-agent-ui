// Renders one ToolField by kind. Most kinds map to a plain Radix control; the
// enum kinds become Select dropdowns, `bool` a Switch, and `tableId` the live
// TableIdField loader. Values flow up as string (or boolean for `bool`) into the
// args bag; the registry's extractors own coercion/validation at run time.

import { Box, Flex, Select, Switch, Text, TextArea, TextField } from '@radix-ui/themes'
import type { FilingRef } from '@shared/ipc'
import type { SelectOption, ToolField } from './types'
import { TableIdField } from './TableIdField'

const FORM_OPTIONS: SelectOption[] = [
  { value: '10-K', label: '10-K' },
  { value: '10-Q', label: '10-Q' },
  { value: '8-K', label: '8-K' },
  { value: '20-F', label: '20-F' }
]
const STATEMENT_OPTIONS: SelectOption[] = [
  { value: 'income_statement', label: 'income_statement' },
  { value: 'balance_sheet', label: 'balance_sheet' },
  { value: 'cash_flow', label: 'cash_flow' }
]
const QUERY_MODE_OPTIONS: SelectOption[] = [
  { value: 'raw', label: 'raw' },
  { value: 'rewrite', label: 'rewrite' },
  { value: 'hyde', label: 'hyde' }
]
const TRANSFORM_MODE_OPTIONS: SelectOption[] = [
  { value: 'rewrite', label: 'rewrite' },
  { value: 'hyde', label: 'hyde' }
]

function optionsFor(field: ToolField): SelectOption[] {
  if (field.options) return field.options
  switch (field.kind) {
    case 'form':
      return FORM_OPTIONS
    case 'statement':
      return STATEMENT_OPTIONS
    case 'queryMode':
      return QUERY_MODE_OPTIONS
    case 'transformMode':
      return TRANSFORM_MODE_OPTIONS
    default:
      return []
  }
}

export interface FieldInputProps {
  field: ToolField
  value: unknown
  onChange: (value: string | boolean) => void
  /** Context for the tableId loader. */
  filingRef: FilingRef | null
  sidecarReady: boolean
}

export function FieldInput({
  field,
  value,
  onChange,
  filingRef,
  sidecarReady
}: FieldInputProps): React.JSX.Element {
  const sv = typeof value === 'string' ? value : ''

  function control(): React.JSX.Element {
    switch (field.kind) {
      case 'bool':
        return (
          <Flex align="center" gap="2">
            <Switch checked={Boolean(value)} onCheckedChange={(c) => onChange(c)} />
            <Text size="1" color="gray">
              {value ? 'true' : 'false'}
            </Text>
          </Flex>
        )
      case 'form':
      case 'statement':
      case 'queryMode':
      case 'transformMode': {
        const opts = optionsFor(field)
        return (
          <Select.Root value={sv || undefined} onValueChange={onChange}>
            <Select.Trigger
              placeholder={field.placeholder ?? 'Select…'}
              style={{ minWidth: 200 }}
            />
            <Select.Content position="popper">
              {opts.map((o) => (
                <Select.Item key={o.value} value={o.value}>
                  {o.label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        )
      }
      case 'tableId':
        return (
          <TableIdField
            value={sv}
            onChange={onChange}
            filingRef={filingRef}
            sidecarReady={sidecarReady}
          />
        )
      case 'longtext':
      case 'json':
        return (
          <TextArea
            size="2"
            value={sv}
            spellCheck={false}
            placeholder={field.placeholder}
            resize="vertical"
            style={
              field.kind === 'json'
                ? { fontFamily: 'var(--code-font-family, monospace)' }
                : undefined
            }
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
          />
        )
      case 'number':
        return (
          <TextField.Root
            size="2"
            type="number"
            value={sv}
            placeholder={field.placeholder}
            style={{ maxWidth: 220 }}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          />
        )
      default:
        // text, numberList, stringList — all free-text inputs.
        return (
          <TextField.Root
            size="2"
            value={sv}
            spellCheck={false}
            placeholder={field.placeholder}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          />
        )
    }
  }

  return (
    <Box>
      <Text size="1" weight="medium" mb="1" style={{ display: 'block' }}>
        {field.label}
        {field.required ? <Text color="tomato"> *</Text> : null}
      </Text>
      {control()}
      {field.help ? (
        <Text size="1" color="gray" mt="1" style={{ display: 'block' }}>
          {field.help}
        </Text>
      ) : null}
    </Box>
  )
}
