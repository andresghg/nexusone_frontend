import { describe, expect, it, vi } from 'vitest'
import type { ModuleRecord } from '@/features/subscriptions/types/subscription'
import { AccessService } from './AccessService'
import type { IOrganizationRepository, OrganizationWithRole } from './OrganizationRepository'

const ORG_ID = 'org-1'
const NOW = new Date('2026-11-27T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const days = (n: number) => new Date(NOW.getTime() + n * DAY)
const mod = (moduleKey: string, paidUntil: Date | null = null, enabled = true): ModuleRecord => ({ moduleKey, enabled, paidUntil })

// El usuario solo es miembro de ORG_ID, con `role`, y esa empresa tiene guardados esos `modules`.
function setup(role: string | undefined, modules: ModuleRecord[]) {
  const repo = {
    findAllByUserId: vi.fn(),
    findByUserAndId: vi.fn(async (_userId: string, organizationId: string) =>
      role && organizationId === ORG_ID ? ({ id: ORG_ID, role } as OrganizationWithRole) : undefined,
    ),
    findByUserAndSlug: vi.fn(),
    slugExists: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    findModules: vi.fn().mockResolvedValue(modules),
  } satisfies IOrganizationRepository

  return { repo, service: new AccessService(repo, () => NOW) }
}
const permsOf = async (role: string, modules: ModuleRecord[]) => (await setup(role, modules).service.resolve('u1', ORG_ID))!.permissions
const hasModule = (perms: string[], key: string) => perms.some((p) => p.startsWith(`${key}.`))

describe('AccessService.resolve', () => {
  it('sin membresía en esa empresa no hay acceso (los módulos se piden en paralelo pero nunca se devuelven)', async () => {
    const { service } = setup(undefined, [mod('pos')])
    expect(await service.resolve('u1', ORG_ID)).toBeNull()
    expect(await service.authorize('u1', ORG_ID, 'pos.inventario.read')).toBeNull()
  })

  it('devuelve también los módulos guardados, para los avisos de suscripción', async () => {
    const modules = [mod('pos', days(10))]
    const { service } = setup('owner', modules)
    expect((await service.resolve('u1', ORG_ID))?.modules).toEqual(modules)
  })

  it('pide membresía y módulos a la vez, no uno detrás del otro', async () => {
    const order: string[] = []
    const repo = {
      findAllByUserId: vi.fn(),
      findByUserAndId: vi.fn(async () => {
        order.push('membership:start')
        await Promise.resolve()
        order.push('membership:end')
        return { id: ORG_ID, role: 'owner' } as OrganizationWithRole
      }),
      findByUserAndSlug: vi.fn(),
      slugExists: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findModules: vi.fn(async () => {
        order.push('modules:start')
        return [] as ModuleRecord[]
      }),
    } satisfies IOrganizationRepository

    await new AccessService(repo, () => NOW).resolve('u1', ORG_ID)
    expect(order.indexOf('modules:start')).toBeLessThan(order.indexOf('membership:end'))
  })

  it('combina el rol con los módulos de ESA empresa', async () => {
    const { repo, service } = setup('owner', [mod('pos', days(10))])
    const access = await service.resolve('u1', ORG_ID)
    expect(repo.findModules).toHaveBeenCalledWith(ORG_ID)
    expect(access?.role).toBe('owner')
    expect(access?.permissions).toContain('pos.inventario.write')
    expect(access?.permissions.some((p) => p.startsWith('finanzas.'))).toBe(false)
  })
})

describe('AccessService.resolve · vigencia del pago', () => {
  it('un módulo pagado funciona completo', async () => {
    const perms = await permsOf('owner', [mod('pos', days(10))])
    expect(perms).toEqual(expect.arrayContaining(['pos.facturacion.create', 'pos.facturacion.void', 'pos.facturacion.configure']))
  })

  it('un módulo sin vencimiento (empresas anteriores al cobro) funciona completo para siempre', async () => {
    const perms = await permsOf('owner', [mod('pos', null)])
    expect(perms).toContain('pos.facturacion.create')
  })

  it('recién vencido (en gracia) todavía funciona completo', async () => {
    const perms = await permsOf('owner', [mod('pos', days(-1))])
    expect(perms).toEqual(expect.arrayContaining(['pos.facturacion.create', 'pos.facturacion.void']))
  })

  it('el último instante de la gracia aún funciona completo, y el siguiente pasa a solo lectura', async () => {
    const lastMoment = new Date(NOW.getTime() - 5 * DAY + 1) // vence hace 5 días menos 1 ms
    expect(await permsOf('owner', [mod('pos', lastMoment)])).toContain('pos.facturacion.create')
    const exactEnd = new Date(NOW.getTime() - 5 * DAY) // la gracia termina justo ahora
    expect(await permsOf('owner', [mod('pos', exactEnd)])).not.toContain('pos.facturacion.create')
  })

  it('pasada la gracia queda solo lectura: se ve, no se crea ni se anula ni se configura', async () => {
    const perms = await permsOf('owner', [mod('pos', days(-30))])
    expect(perms).toEqual(expect.arrayContaining(['pos.facturacion.read', 'pos.clientes.read', 'pos.inventario.read']))
    for (const blocked of ['pos.facturacion.create', 'pos.facturacion.void', 'pos.facturacion.configure', 'pos.clientes.write', 'pos.inventario.write']) {
      expect(perms).not.toContain(blocked)
    }
  })

  it('un módulo apagado no da nada, aunque tenga una fecha pagada futura', async () => {
    expect(hasModule(await permsOf('owner', [mod('pos', days(30), false)]), 'pos')).toBe(false)
  })

  it('un módulo que nunca se contrató no da nada', async () => {
    expect(hasModule(await permsOf('owner', []), 'pos')).toBe(false)
  })

  it('cada módulo tiene su propio estado: uno vencido no afecta a los demás', async () => {
    const perms = await permsOf('owner', [mod('pos', days(-30)), mod('finanzas', days(20))])
    expect(perms).not.toContain('pos.facturacion.create')
    expect(perms).toContain('finanzas.reportes.read')
    expect(hasModule(perms, 'gestion')).toBe(false)
  })

  it('el panel y la configuración quedan siempre: así se puede entrar a contratar', async () => {
    const perms = await permsOf('owner', [])
    expect(perms).toEqual(expect.arrayContaining(['dashboard.read', 'config.empresa.read', 'config.usuarios.read', 'config.suscripcion.read']))
  })

  it('con filas duplicadas del mismo módulo gana la favorable: una vencida no apaga una pagada', async () => {
    const perms = await permsOf('owner', [mod('pos', days(-90)), mod('pos', days(10))])
    expect(perms).toContain('pos.facturacion.create')
  })

  it('la vigencia no da permisos que el rol no tiene', async () => {
    const perms = await permsOf('member', [mod('pos', days(10)), mod('finanzas', days(10))])
    expect(perms).toContain('pos.facturacion.create')
    expect(perms).not.toContain('pos.facturacion.void')
    expect(perms).not.toContain('finanzas.reportes.read')
    expect(perms).not.toContain('config.suscripcion.read') // solo propietarios y administradores ven la suscripción
  })

  it('en solo lectura un miembro conserva solo lo que ya veía', async () => {
    const perms = await permsOf('member', [mod('pos', days(-30))])
    expect(perms).toContain('pos.facturacion.read')
    expect(perms).not.toContain('pos.facturacion.create')
    expect(perms).not.toContain('pos.clientes.write')
  })

  it('usa la hora inyectada: el mismo módulo cambia de estado con el reloj', async () => {
    const repo = setup('owner', [mod('pos', days(1))]).repo
    const early = new AccessService(repo, () => NOW)
    const late = new AccessService(repo, () => days(10))
    expect((await early.resolve('u1', ORG_ID))!.permissions).toContain('pos.facturacion.create')
    expect((await late.resolve('u1', ORG_ID))!.permissions).not.toContain('pos.facturacion.create')
  })
})

describe('AccessService.authorize', () => {
  it('concede lo que el estado permite y niega el resto', async () => {
    const { service } = setup('owner', [mod('pos', days(-30))]) // solo lectura
    expect(await service.authorize('u1', ORG_ID, 'pos.facturacion.read')).toMatchObject({ organizationId: ORG_ID, role: 'owner' })
    expect(await service.authorize('u1', ORG_ID, 'pos.facturacion.create')).toBeNull()
  })

  it('sin membresía niega todo', async () => {
    expect(await setup(undefined, [mod('pos')]).service.authorize('u1', ORG_ID, 'dashboard.read')).toBeNull()
  })
})
