import { Box, Flex, ScrollArea, Text } from '@radix-ui/themes'
import { NavLink } from 'react-router-dom'
import {
  BarChartIcon,
  ChatBubbleIcon,
  MagnifyingGlassIcon,
  FileTextIcon,
  TableIcon,
  LayersIcon,
  MixIcon
} from '@radix-ui/react-icons'
import type { ReactNode } from 'react'
import './sidebar.css'

const NAV = [
  { to: '/agent', label: 'Agent', icon: <ChatBubbleIcon /> },
  { to: '/financebench', label: 'FinanceBench', icon: <BarChartIcon /> },
  { to: '/edgar-tools', label: 'EDGAR Tools', icon: <MagnifyingGlassIcon /> },
  { to: '/tool-bench', label: 'Tool Bench', icon: <MixIcon /> },
  { to: '/workbench', label: 'Workbench', icon: <TableIcon /> },
  { to: '/retrieval', label: 'Retrieval Lab', icon: <LayersIcon /> },
  { to: '/filings', label: 'SEC Filings', icon: <FileTextIcon /> }
]

function NavItem({
  to,
  label,
  icon
}: {
  to: string
  label: string
  icon: ReactNode
}): React.JSX.Element {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => (isActive ? 'nav-item nav-item--active' : 'nav-item')}
    >
      <Flex align="center" gap="2" px="3" py="2">
        {icon}
        <Text size="2" weight="medium">
          {label}
        </Text>
      </Flex>
    </NavLink>
  )
}

export function Sidebar(): React.JSX.Element {
  return (
    <Box
      width="240px"
      flexShrink="0"
      style={{ borderRight: '1px solid var(--gray-a5)', background: 'var(--gray-a2)' }}
    >
      <Flex direction="column" height="100%">
        <Box p="4">
          <Text size="3" weight="bold">
            SEC Filings Agent
          </Text>
        </Box>
        <ScrollArea type="auto" scrollbars="vertical" style={{ flex: 1 }}>
          <Flex direction="column" gap="1" px="2">
            {NAV.map((n) => (
              <NavItem key={n.to} {...n} />
            ))}
          </Flex>
        </ScrollArea>
        <Box p="3">
          <Text size="1" color="gray">
            Frontend over the sec_filings engine
          </Text>
        </Box>
      </Flex>
    </Box>
  )
}
