import { describe, expect, it } from 'vitest'
import { PERMISSIONS } from '@/types/navigation'
import { ALWAYS_ON } from '@/features/organization/permissions'
import { CATALOG_CURRENCY, MODULE_CATALOG } from './catalog'
import { PAID_MODULE_KEYS } from './types/subscription'

describe('catálogo de módulos', () => {
  it('tiene exactamente los módulos vendibles, cada uno con su propia clave', () => {
    expect(Object.keys(MODULE_CATALOG).sort()).toEqual([...PAID_MODULE_KEYS].sort())
    for (const key of PAID_MODULE_KEYS) expect(MODULE_CATALOG[key].key).toBe(key)
  })

  it('cada precio es un entero positivo (sin decimales ni cero: una orden sin monto no existe)', () => {
    for (const entry of Object.values(MODULE_CATALOG)) {
      expect(Number.isInteger(entry.monthlyPrice)).toBe(true)
      expect(entry.monthlyPrice).toBeGreaterThan(0)
    }
  })

  it('cada módulo tiene nombre y descripción para mostrar', () => {
    for (const entry of Object.values(MODULE_CATALOG)) {
      expect(entry.name.trim()).not.toBe('')
      expect(entry.description.trim()).not.toBe('')
    }
  })

  it('la moneda es un código de 3 letras', () => {
    expect(CATALOG_CURRENCY).toMatch(/^[A-Z]{3}$/)
  })

  it('todo permiso pertenece a un módulo siempre activo o a uno que se vende: no hay módulos huérfanos', () => {
    for (const permission of PERMISSIONS) {
      const moduleKey = permission.split('.')[0]
      expect(ALWAYS_ON.has(moduleKey) || (PAID_MODULE_KEYS as readonly string[]).includes(moduleKey), permission).toBe(true)
    }
  })
})
