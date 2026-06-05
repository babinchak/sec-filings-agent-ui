import { Box, Flex, ScrollArea, Separator } from '@radix-ui/themes'
import { Routes, Route, Navigate } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import Agent from '../pages/Agent'
import FinanceBench from '../pages/FinanceBench'
import EdgarTools from '../pages/EdgarTools'
import ToolBench from '../pages/ToolBench'
import Workbench from '../pages/Workbench'
import Retrieval from '../pages/Retrieval'
import Filings from '../pages/Filings'
import Settings from '../pages/Settings'

export function AppShell(): React.JSX.Element {
  return (
    <Flex height="100vh" width="100%" overflow="hidden">
      <Sidebar />
      <Flex direction="column" flexGrow="1" minWidth="0">
        <Header />
        <Separator size="4" />
        <ScrollArea type="auto" scrollbars="vertical" style={{ flex: 1 }}>
          <Box p="5">
            <Routes>
              <Route path="/" element={<Navigate to="/financebench" replace />} />
              <Route path="/agent" element={<Agent />} />
              <Route path="/financebench" element={<FinanceBench />} />
              <Route path="/edgar-tools" element={<EdgarTools />} />
              <Route path="/tool-bench" element={<ToolBench />} />
              <Route path="/workbench" element={<Workbench />} />
              <Route path="/retrieval" element={<Retrieval />} />
              <Route path="/filings" element={<Filings />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/financebench" replace />} />
            </Routes>
          </Box>
        </ScrollArea>
      </Flex>
    </Flex>
  )
}
