import { describe, expect, it } from 'vitest'
import { navigationConfig } from '@/config/navigation'
import type { NavigationItem } from '@/types/navigation'
import { AVAILABLE_MODULES, BUSINESS_PROFILES } from './businessProfiles'

const flatten = (items: NavigationItem[]): NavigationItem[] => items.flatMap((item) => ('children' in item && item.children ? [item, ...flatten(item.children)] : [item]))
const allItems = flatten(navigationConfig.flatMap((group) => group.items))

describe('la landing no promete más de lo que el producto tiene', () => {
  it.each(AVAILABLE_MODULES)('"%s" existe en la navegación y no está marcado como "Pronto" ni apagado', (name) => {
    const matches = allItems.filter((item) => item.label === name)
    expect(matches.length, `no hay un ítem "${name}" en la navegación`).toBeGreaterThan(0)
    for (const item of matches) {
      expect(['soon', 'disabled'], `"${name}" figura como ${('status' in item && item.status) || 'activo'}`).not.toContain('status' in item ? item.status : undefined)
    }
  })

  it('ningún módulo marcado "Pronto" aparece como disponible', () => {
    const soon = allItems.filter((item) => 'status' in item && item.status === 'soon').map((item) => item.label)
    expect(soon.length).toBeGreaterThan(0)
    for (const name of AVAILABLE_MODULES) expect(soon).not.toContain(name)
    for (const profile of BUSINESS_PROFILES) {
      for (const entry of profile.modules.filter((m) => m.kind === 'available')) expect(soon).not.toContain(entry.name)
    }
  })
})

describe('BUSINESS_PROFILES', () => {
  it('cada perfil tiene identificador y nombre únicos', () => {
    expect(new Set(BUSINESS_PROFILES.map((p) => p.id)).size).toBe(BUSINESS_PROFILES.length)
    expect(new Set(BUSINESS_PROFILES.map((p) => p.label)).size).toBe(BUSINESS_PROFILES.length)
  })

  it('lo que se marca como disponible es solo lo disponible, y lo "a medida" nunca coincide con algo que ya existe', () => {
    const available = new Set<string>(AVAILABLE_MODULES)
    for (const profile of BUSINESS_PROFILES) {
      for (const entry of profile.modules) {
        if (entry.kind === 'available') expect(available.has(entry.name), `${profile.label}: ${entry.name}`).toBe(true)
        else expect(available.has(entry.name), `${profile.label}: ${entry.name} ya existe`).toBe(false)
      }
    }
  })

  it('ningún perfil repite un módulo y todos tienen módulos y una explicación', () => {
    for (const profile of BUSINESS_PROFILES) {
      const names = profile.modules.map((m) => m.name)
      expect(names.length).toBeGreaterThanOrEqual(3)
      expect(new Set(names).size).toBe(names.length)
      expect(profile.caption.trim().length).toBeGreaterThan(20)
    }
  })

  it('la primera, la que se ve al cargar, demuestra la idea: tiene un módulo a medida', () => {
    expect(BUSINESS_PROFILES[0].modules.some((m) => m.kind === 'custom')).toBe(true)
  })

  it('hay al menos un negocio que no necesita nada a medida (no todo es "te lo construimos")', () => {
    expect(BUSINESS_PROFILES.some((p) => p.modules.every((m) => m.kind === 'available'))).toBe(true)
  })

  it('a quien necesita algo a medida se le dice que hoy no existe', () => {
    for (const profile of BUSINESS_PROFILES.filter((p) => p.modules.some((m) => m.kind === 'custom'))) {
      expect(profile.caption).toMatch(/no existe|se desarrolla|se construye|se desarrollan|construye/i)
    }
  })
})
