import { describe, expect, it, vi } from 'vitest'
import type { Access, IAccessResolver } from '@/features/organization/services/AccessService'
import type { ModuleRecord } from '../types/subscription'
import { SubscriptionService } from './SubscriptionService'

const NOW = new Date('2026-11-27T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const records: ModuleRecord[] = [{ moduleKey: 'pos', enabled: true, paidUntil: new Date(NOW.getTime() + 10 * DAY) }]

const setup = (role: string | null) => {
  const authorize = vi.fn(async (_u: string, org: string) => (role ? ({ organizationId: org, role, permissions: [] } as Access) : null))
  const findModules = vi.fn(async () => records)
  const access: IAccessResolver = { authorize }
  return { authorize, findModules, service: new SubscriptionService({ findModules }, access, () => NOW) }
}

describe('SubscriptionService.overview', () => {
  it('exige el permiso de ver la suscripción', async () => {
    const { authorize, service } = setup('owner')
    await service.overview('u1', 'org-1')
    expect(authorize).toHaveBeenCalledWith('u1', 'org-1', 'config.suscripcion.read')
  })

  it('sin permiso devuelve null y no consulta los módulos', async () => {
    const { findModules, service } = setup(null)
    expect(await service.overview('u1', 'org-1')).toBeNull()
    expect(findModules).not.toHaveBeenCalled()
  })

  it('consulta los módulos de la empresa autorizada', async () => {
    const { findModules, service } = setup('owner')
    await service.overview('u1', 'org-1')
    expect(findModules).toHaveBeenCalledWith('org-1')
  })

  it('el propietario puede pagar', async () => {
    expect((await setup('owner').service.overview('u1', 'org-1'))?.canPay).toBe(true)
  })

  it.each(['admin', 'member', 'otro'])('el rol %s ve la suscripción pero no paga', async (role) => {
    expect((await setup(role).service.overview('u1', 'org-1'))?.canPay).toBe(false)
  })

  it('devuelve el estado de los módulos con la hora inyectada', async () => {
    const view = await setup('owner').service.overview('u1', 'org-1')
    expect(view?.overview.modules.find((m) => m.key === 'pos')).toMatchObject({ state: 'active', daysLeft: 10 })
    expect(view?.overview.modules.find((m) => m.key === 'gestion')?.state).toBe('off')
  })
})
