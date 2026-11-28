'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'

export type ThemeMode = 'dark' | 'light'

interface ThemeContextValue {
  theme: ThemeMode
  setTheme: (mode: ThemeMode) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  setTheme: () => {},
  toggleTheme: () => {},
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('dark')

  const applyThemeClass = useCallback((mode: ThemeMode) => {
    const root = document.documentElement
    root.classList.remove('dark', 'light')
    root.classList.add(mode)
  }, [])

  useEffect(() => {
    try {
      const saved = localStorage.getItem('trademind_theme') as ThemeMode | null
      const initial: ThemeMode = saved === 'light' || saved === 'dark' ? saved : 'dark'
      setThemeState(initial)
      applyThemeClass(initial)
    } catch {
      applyThemeClass('dark')
    }
  }, [applyThemeClass])

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      setThemeState(mode)
      applyThemeClass(mode)
      try {
        localStorage.setItem('trademind_theme', mode)
      } catch {
        // ignore
      }
    },
    [applyThemeClass]
  )

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }, [theme, setTheme])

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
