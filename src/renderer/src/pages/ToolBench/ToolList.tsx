// The left rail: a searchable, grouped list of every registered tool. Filtering
// matches the tool name / id / summary. Selecting a tool drives the runner pane.
// Sidecar tools show a subtle dot when the sidecar isn't ready (they can still be
// selected; the run is gated in the runner).

import { useMemo, useState } from 'react'
import { Badge, Box, Flex, ScrollArea, Text, TextField } from '@radix-ui/themes'
import { MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { GROUP_LABEL, GROUP_ORDER, TOOLS } from './registry'
import type { ToolDef } from './types'

export interface ToolListProps {
  selectedId: string
  onSelect: (tool: ToolDef) => void
  sidecarReady: boolean
}

export function ToolList({ selectedId, onSelect, sidecarReady }: ToolListProps): React.JSX.Element {
  const [query, setQuery] = useState('')

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = (t: ToolDef): boolean =>
      q === '' ||
      t.name.toLowerCase().includes(q) ||
      t.id.toLowerCase().includes(q) ||
      t.summary.toLowerCase().includes(q)
    return GROUP_ORDER.map((ns) => ({
      ns,
      label: GROUP_LABEL[ns],
      tools: TOOLS.filter((t) => t.ns === ns && match(t))
    })).filter((g) => g.tools.length > 0)
  }, [query])

  return (
    <Flex direction="column" gap="2" style={{ width: 280, flexShrink: 0 }}>
      <TextField.Root
        size="2"
        placeholder="Filter tools…"
        value={query}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
      >
        <TextField.Slot>
          <MagnifyingGlassIcon height="14" width="14" />
        </TextField.Slot>
      </TextField.Root>

      <ScrollArea type="auto" scrollbars="vertical" style={{ maxHeight: 'calc(100vh - 220px)' }}>
        <Flex direction="column" gap="3" pr="2">
          {groups.map((group) => (
            <Box key={group.ns}>
              <Text size="1" color="gray" weight="medium" mb="1" style={{ display: 'block' }}>
                {group.label}
              </Text>
              <Flex direction="column" gap="1">
                {group.tools.map((tool) => {
                  const active = tool.id === selectedId
                  const dimmed = tool.transport === 'sidecar' && !sidecarReady
                  return (
                    <Box key={tool.id} asChild>
                      <button
                        type="button"
                        className={active ? 'tb-tool tb-tool--active' : 'tb-tool'}
                        onClick={() => onSelect(tool)}
                      >
                        <Flex align="center" justify="between" gap="2">
                          <Text size="2" weight={active ? 'medium' : 'regular'}>
                            {tool.name}
                          </Text>
                          {dimmed ? (
                            <Box className="tb-dot" title="Sidecar not ready" />
                          ) : tool.transport === 'main' ? (
                            <Badge size="1" variant="soft" color="gray">
                              direct
                            </Badge>
                          ) : null}
                        </Flex>
                      </button>
                    </Box>
                  )
                })}
              </Flex>
            </Box>
          ))}
          {groups.length === 0 ? (
            <Text size="1" color="gray">
              No tools match “{query}”.
            </Text>
          ) : null}
        </Flex>
      </ScrollArea>
    </Flex>
  )
}
