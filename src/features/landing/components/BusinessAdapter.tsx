'use client'

import { useId, useState } from 'react'
import { cn } from '@/lib/utils'
import { BUSINESS_PROFILES } from '../data/businessProfiles'

/**
 * La idea del producto, demostrada: eliges cómo trabaja tu negocio y el menú se rearma. Lo que ya existe sale normal;
 * lo que habría que construir sale resaltado "A medida". Es una ilustración, no la aplicación real.
 */
export function BusinessAdapter() {
  const [selectedId, setSelectedId] = useState(BUSINESS_PROFILES[0].id)
  const name = useId()
  const profile = BUSINESS_PROFILES.find((p) => p.id === selectedId) ?? BUSINESS_PROFILES[0]

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Elige cómo trabaja tu negocio</legend>
        <div className="flex flex-wrap gap-2">
          {BUSINESS_PROFILES.map((option) => (
            <label key={option.id} className="relative">
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={option.id === selectedId}
                onChange={() => setSelectedId(option.id)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  'flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm transition-colors',
                  'hover:bg-muted peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background',
                  'peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
                )}
              >
                {option.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div aria-live="polite" className="rounded-xl border bg-card p-4">
        <p className="mb-3 text-sm text-muted-foreground">Así se vería tu menú</p>
        <ul aria-label={`Módulos para ${profile.label}`} className="space-y-1.5">
          {profile.modules.map((module) => (
            <li
              key={module.name}
              className={cn(
                'flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm',
                module.kind === 'custom' ? 'border-dashed border-foreground/60 bg-[#FFC83D] font-medium text-[#1a1a1a]' : 'border-transparent bg-muted/60',
              )}
            >
              <span>{module.name}</span>
              <span className={cn('text-xs', module.kind === 'custom' ? 'font-semibold' : 'text-muted-foreground')}>
                {module.kind === 'custom' ? 'A medida' : 'Disponible'}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm">{profile.caption}</p>
      </div>

      <p className="text-xs text-muted-foreground">
        Ejemplo ilustrativo. Los módulos “A medida” todavía no existen: se desarrollan según lo que necesite tu negocio.
      </p>
    </div>
  )
}
