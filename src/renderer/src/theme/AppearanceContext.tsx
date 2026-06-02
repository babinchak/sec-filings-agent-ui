import { useEffect, useState, type ReactNode } from 'react'
import {
  APPEARANCE_STORAGE_KEY,
  AppearanceContext,
  readInitialAppearance,
  type Appearance
} from './appearance'

export function AppearanceProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [appearance, setAppearance] = useState<Appearance>(readInitialAppearance)

  useEffect(() => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, appearance)
  }, [appearance])

  const toggle = (): void => setAppearance((a) => (a === 'dark' ? 'light' : 'dark'))

  return (
    <AppearanceContext.Provider value={{ appearance, toggle }}>
      {children}
    </AppearanceContext.Provider>
  )
}
