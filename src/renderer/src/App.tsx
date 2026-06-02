import { Theme } from '@radix-ui/themes'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HashRouter } from 'react-router-dom'
import { AppearanceProvider } from './theme/AppearanceContext'
import { useAppearance } from './theme/appearance'
import { AppShell } from './shell/AppShell'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } }
})

function ThemedApp(): React.JSX.Element {
  const { appearance } = useAppearance()
  return (
    <Theme
      appearance={appearance}
      accentColor="indigo"
      grayColor="slate"
      radius="medium"
      panelBackground="solid"
      style={{ height: '100%', width: '100%' }}
    >
      <AppShell />
    </Theme>
  )
}

function App(): React.JSX.Element {
  return (
    <QueryClientProvider client={queryClient}>
      <AppearanceProvider>
        <HashRouter>
          <ThemedApp />
        </HashRouter>
      </AppearanceProvider>
    </QueryClientProvider>
  )
}

export default App
