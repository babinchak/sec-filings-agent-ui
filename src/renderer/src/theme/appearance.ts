import { createContext, useContext } from 'react'

export type Appearance = 'light' | 'dark'
export const APPEARANCE_STORAGE_KEY = 'appearance'

export interface AppearanceContextValue {
  appearance: Appearance
  toggle: () => void
}

export const AppearanceContext = createContext<AppearanceContextValue>({
  appearance: 'dark',
  toggle: () => {}
})

export function readInitialAppearance(): Appearance {
  const saved = localStorage.getItem(APPEARANCE_STORAGE_KEY)
  if (saved === 'light' || saved === 'dark') return saved
  // dark default; fall back to the OS preference only when it is explicitly light
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export const useAppearance = (): AppearanceContextValue => useContext(AppearanceContext)
