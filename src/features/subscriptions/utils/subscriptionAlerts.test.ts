import { describe, expect, it } from 'vitest'
import { EXPIRY_WARNING_DAYS } from '../constants'
import type { ModuleRecord, SubscriptionAlert } from '../types/subscription'
import { buildSubscriptionAlerts, joinNames, type AlertAudience } from './subscriptionAlerts'
import { buildSubscriptionOverview } from './subscriptionOverview'

const NOW = new Date('2026-11-27T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const days = (n: number) => new Date(NOW.getTime() + n * DAY)
const rec = (moduleKey: string, paidUntil: Date | null): ModuleRecord => ({ moduleKey, enabled: true, paidUntil })
const OWNER: AlertAudience = { basePath: '/dashboard/acme', canPay: true, canView: true }
const ADMIN: AlertAudience = { basePath: '/dashboard/acme', canPay: false, canView: true }
const MEMBER: AlertAudience = { basePath: '/dashboard/acme', canPay: false, canView: false }
const alerts = (records: ModuleRecord[], audience: AlertAudience = OWNER) => buildSubscriptionAlerts(buildSubscriptionOverview(records, NOW), audience)
const one = (records: ModuleRecord[], audience?: AlertAudience): SubscriptionAlert => {
  const list = alerts(records, audience)
  expect(list).toHaveLength(1)
  return list[0]
}
const ALL_OK = [rec('pos', days(60)), rec('gestion', days(60)), rec('finanzas', days(60))]

describe('joinNames', () => {
  it('une en español', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['POS'])).toBe('POS')
    expect(joinNames(['POS', 'Gestión'])).toBe('POS y Gestión')
    expect(joinNames(['POS', 'Gestión', 'Finanzas'])).toBe('POS, Gestión y Finanzas')
  })
})

describe('buildSubscriptionAlerts', () => {
  it('con todo pagado y lejos de vencer no hay avisos', () => {
    expect(alerts(ALL_OK)).toEqual([])
  })

  it('sin vencimiento (empresas anteriores al cobro) tampoco avisa', () => {
    expect(alerts([rec('pos', null), rec('gestion', null), rec('finanzas', null)])).toEqual([])
  })

  it('un módulo apagado entre otros sanos no genera aviso', () => {
    expect(alerts([rec('pos', days(60))])).toEqual([])
  })

  describe('solo lectura', () => {
    it('es crítico, nombra el módulo y lleva al propietario a renovar', () => {
      const a = one([rec('pos', days(-30)), rec('gestion', days(60)), rec('finanzas', days(60))])
      expect(a).toMatchObject({ id: 'read_only', severity: 'critical', href: '/dashboard/acme/configuracion/suscripcion', linkLabel: 'Renovar' })
      expect(a.message).toBe('POS está en solo lectura porque venció el pago: puedes ver y exportar tus datos, pero no crear ni editar.')
    })

    it('varios módulos van en plural y en un solo aviso', () => {
      const a = one([rec('pos', days(-30)), rec('gestion', days(-30)), rec('finanzas', days(60))])
      expect(a.message).toMatch(/^POS y Gestión están en solo lectura/)
    })

    it('a un administrador le dice que avise al propietario y le deja ver la suscripción', () => {
      const a = one([rec('pos', days(-30)), rec('gestion', days(60)), rec('finanzas', days(60))], ADMIN)
      expect(a.message).toMatch(/Avisa al propietario de la empresa\.$/)
      expect(a).toMatchObject({ href: '/dashboard/acme/configuracion/suscripcion', linkLabel: 'Ver suscripción' })
    })

    it('a un miembro sin acceso a la suscripción no le da enlace', () => {
      const a = one([rec('pos', days(-30)), rec('gestion', days(60)), rec('finanzas', days(60))], MEMBER)
      expect(a.message).toMatch(/Avisa al propietario/)
      expect(a).toMatchObject({ href: null, linkLabel: null })
    })
  })

  describe('gracia', () => {
    it('es una advertencia con los días que quedan antes de pasar a solo lectura', () => {
      const a = one([rec('pos', days(-2)), rec('gestion', days(60)), rec('finanzas', days(60))])
      expect(a).toMatchObject({ id: 'grace', severity: 'warning' })
      expect(a.message).toBe('El pago de POS venció. Tienes 3 días para renovar antes de pasar a solo lectura.')
    })

    it('cuenta los días del módulo más urgente y usa el singular con un día', () => {
      const urgent = one([rec('pos', days(-1)), rec('gestion', days(-4.5)), rec('finanzas', days(60))])
      expect(urgent.message).toBe('El pago de POS y Gestión venció. Tienes 1 día para renovar antes de pasar a solo lectura.')
    })
  })

  describe('por vencer', () => {
    it('avisa dentro de la ventana, con los días que quedan', () => {
      const a = one([rec('pos', days(3)), rec('gestion', days(60)), rec('finanzas', days(60))])
      expect(a).toMatchObject({ id: 'expiring', severity: 'info' })
      expect(a.message).toBe('El pago de POS vence en 3 días.')
    })

    it('el último día de la ventana avisa y el siguiente no', () => {
      const inside = alerts([rec('pos', days(EXPIRY_WARNING_DAYS)), rec('gestion', days(60)), rec('finanzas', days(60))])
      const outside = alerts([rec('pos', days(EXPIRY_WARNING_DAYS + 1)), rec('gestion', days(60)), rec('finanzas', days(60))])
      expect(inside.map((a) => a.id)).toEqual(['expiring'])
      expect(outside).toEqual([])
    })

    it('vence en menos de un día se lee "1 día" (no "0 días")', () => {
      expect(one([rec('pos', days(0.25)), rec('gestion', days(60)), rec('finanzas', days(60))]).message).toBe('El pago de POS vence en 1 día.')
    })
  })

  describe('sin módulos', () => {
    it('propone elegir módulos al propietario', () => {
      expect(one([])).toMatchObject({ id: 'none', severity: 'info', href: '/dashboard/acme/configuracion/suscripcion', linkLabel: 'Elegir módulos' })
      expect(one([]).message).toBe('Aún no has activado ningún módulo. Elige los que necesites para empezar.')
    })

    it('a quien no paga le pide hablar con el propietario', () => {
      expect(one([], ADMIN).message).toMatch(/Pide al propietario que los active\.$/)
      expect(one([], MEMBER)).toMatchObject({ href: null, linkLabel: null })
    })

    it('apagados por completo cuenta como sin módulos', () => {
      const off = [0, 1, 2].map((i) => ({ moduleKey: ['pos', 'gestion', 'finanzas'][i], enabled: false, paidUntil: days(30) }))
      expect(alerts(off).map((a) => a.id)).toEqual(['none'])
    })

    it('no aparece si hay aunque sea un módulo vencido: ese caso tiene su propio aviso', () => {
      expect(alerts([rec('pos', days(-30))]).map((a) => a.id)).toEqual(['read_only'])
    })
  })

  it('varios avisos salen del más grave al más leve', () => {
    const list = alerts([rec('pos', days(-30)), rec('gestion', days(-1)), rec('finanzas', days(2))])
    expect(list.map((a) => a.id)).toEqual(['read_only', 'grace', 'expiring'])
    expect(list.map((a) => a.severity)).toEqual(['critical', 'warning', 'info'])
  })

  it('un módulo aparece en un solo aviso a la vez', () => {
    const list = alerts([rec('pos', days(-30)), rec('gestion', days(-1)), rec('finanzas', days(2))])
    const mentions = (name: string) => list.filter((a) => a.message.includes(name)).length
    expect(mentions('POS')).toBe(1)
    expect(mentions('Gestión')).toBe(1)
    expect(mentions('Finanzas')).toBe(1)
  })
})
