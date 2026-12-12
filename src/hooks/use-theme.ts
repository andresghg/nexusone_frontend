import { useCallback, useEffect } from 'react'
import { useLocalStorageValue } from '@/hooks/use-local-storage-value'
import { useMediaQuery } from '@/hooks/use-media-query'
import { THEME_KEY } from '@/lib/theme-script'

type Theme = 'light' | 'dark'
export type ThemePreference = Theme | 'system'

/**
 * Dark mode por clase (`document.documentElement.classList`).
 * Preparado desde la arquitectura: ningún componente usa colores hardcodeados,
 * solo tokens semánticos de Tailwind (bg-background, text-muted-foreground...),
 * por lo que el tema se adapta sin tocar un solo componente.
 *
 * Mientras la persona no elija, se sigue el tema del sistema; al elegir se guarda su preferencia.
 */
export function useTheme() {
  const [stored, setStored] = useLocalStorageValue(THEME_KEY)
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)')
  const theme: Theme = stored === 'light' || stored === 'dark' ? stored : prefersDark ? 'dark' : 'light'

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  const toggleTheme = useCallback(() => setStored(theme === 'dark' ? 'light' : 'dark'), [theme, setStored])

  /** Lo que la persona eligió: 'system' mientras no haya elegido (o si volvió a "Auto"). */
  const preference: ThemePreference = stored === 'light' || stored === 'dark' ? stored : 'system'
  /** 'system' se guarda como texto: la regla de arriba y el script del <head> lo tratan como "sigue al sistema". */
  const setPreference = useCallback((next: ThemePreference) => setStored(next), [setStored])

  return { theme, toggleTheme, preference, setPreference }
}
