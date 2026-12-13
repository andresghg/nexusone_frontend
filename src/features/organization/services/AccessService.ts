import { cache } from 'react'
import type { Permission } from '@/types/navigation'
import type { ModuleRecord } from '@/features/subscriptions/types/subscription'
import { buildModuleAccessMap } from '@/features/subscriptions/utils/moduleAccessMap'
import { resolvePermissionsWithAccess } from '../permissions'
import { organizationRepository, type IOrganizationRepository } from './OrganizationRepository'

export type Access = {
  organizationId: string
  role: string
  permissions: Permission[]
}

/** Acceso completo: además de rol y permisos, los módulos guardados de la empresa (para avisos de suscripción). */
export type ResolvedAccess = Access & { modules: ModuleRecord[] }

/** Contrato que usan los services de los módulos (y sus tests, con un falso). */
export interface IAccessResolver {
  authorize(userId: string, organizationId: string, permission: Permission): Promise<Access | null>
}

// Dentro de un mismo request (render de una página, su layout, una acción) el acceso de un usuario a una empresa
// se calcula UNA vez: el layout, la página y cada service que llama a `authorize` comparten el resultado.
// Fuera de React (pruebas, scripts) `cache` no memoriza nada, así que cada llamada consulta de nuevo.
const resolveOnce = cache((service: AccessService, userId: string, organizationId: string) =>
  service.load(userId, organizationId),
)

export class AccessService implements IAccessResolver {
  constructor(
    private organizations: IOrganizationRepository,
    private now: () => Date = () => new Date(),
  ) {}

  // Rol en ESA empresa + estado de pago de cada módulo de ESA empresa = permisos efectivos:
  // módulo activo o en gracia → completo; vencido → solo lectura; sin contratar → nada.
  resolve(userId: string, organizationId: string): Promise<ResolvedAccess | null> {
    return resolveOnce(this, userId, organizationId)
  }

  /** @internal Consulta real (membresía y módulos en paralelo). Usa `resolve`, que la memoriza por request. */
  async load(userId: string, organizationId: string): Promise<ResolvedAccess | null> {
    // Los módulos se piden ya, sin esperar a la membresía: si no es miembro se descartan (no se devuelven nunca).
    const [membership, modules] = await Promise.all([
      this.organizations.findByUserAndId(userId, organizationId),
      this.organizations.findModules(organizationId),
    ])
    if (!membership) return null

    return {
      organizationId: membership.id,
      role: membership.role,
      permissions: resolvePermissionsWithAccess(membership.role, buildModuleAccessMap(modules, this.now())),
      modules,
    }
  }

  // Devuelve el acceso solo si incluye el permiso pedido; si no, null.
  async authorize(userId: string, organizationId: string, permission: Permission) {
    const access = await this.resolve(userId, organizationId)
    return access?.permissions.includes(permission) ? access : null
  }
}

export const accessService = new AccessService(organizationRepository)
