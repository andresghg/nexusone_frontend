'use client'

import { useId } from 'react'
import { useTheme, type ThemePreference } from '@/hooks/use-theme'
import { cn } from '@/lib/utils'

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Auto' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
]

/** Elegir el tema a mano o dejar que siga al sistema (igual que el panel). Radios reales, zonas táctiles de 44 px. */
export function ThemeSwitcher() {
  const { preference, setPreference } = useTheme()
  const name = useId()

  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="sr-only">Tema de la página</legend>
      <div className="flex gap-0.5 rounded-lg border p-0.5">
        {OPTIONS.map((option) => (
          <label key={option.value} className="relative">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={preference === option.value}
              onChange={() => setPreference(option.value)}
              className="peer sr-only"
            />
            <span
              className={cn(
                'flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors',
                'hover:text-foreground peer-checked:bg-foreground peer-checked:text-background',
                'peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
