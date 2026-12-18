import type { ModuleAccess } from '@/features/subscriptions/types/subscription'
import { PERMISSIONS, type Permission } from '@/types/navigation'

export const ORGANIZATION_ROLES = ['owner', 'admin', 'member'] as const
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number]

const MEMBER_PERMISSIONS: readonly Permission[] = [
  'dashboard.read',
  'pos.facturacion.read',
  'pos.facturacion.create',
  'pos.clientes.read',
  'pos.clientes.write',
  'pos.inventario.read',
  'gestion.agenda.read',
  'gestion.agenda.write',
  'gestion.tareas.read',
  'gestion.mensajeria.read',
  'config.empresa.read',
]

export const ROLE_PERMISSIONS: Record<OrganizationRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS,
  member: MEMBER_PERMISSIONS, // sin finanzas ni gestión de usuarios
}

// Módulos que no se activan ni desactivan por empresa
export const ALWAYS_ON = new Set(['dashboard', 'config'])

export function resolvePermissions(
  role: string,
  enabledModules: readonly string[],
): Permission[] {
  const granted = ROLE_PERMISSIONS[role as OrganizationRole] ?? []
  return granted.filter((permission) => {
    const moduleKey = permission.split('.')[0] // 'pos.inventario.read' → 'pos'
    return ALWAYS_ON.has(moduleKey) || enabledModules.includes(moduleKey)
  })
}

/**
 * Igual que resolvePermissions, pero con el estado de pago de cada módulo:
 * - active / grace → todos los permisos del rol en ese módulo.
 * - read_only      → solo los de lectura (`.read`): se puede ver y exportar, no crear, editar ni anular.
 * - off o ausente  → ninguno.
 */
export function resolvePermissionsWithAccess(
  role: string,
  access: Readonly<Record<string, Pick<ModuleAccess, 'state'> | undefined>>,
): Permission[] {
  const granted = ROLE_PERMISSIONS[role as OrganizationRole] ?? []
  return granted.filter((permission) => {
    const moduleKey = permission.split('.')[0]
    if (ALWAYS_ON.has(moduleKey)) return true
    switch (access[moduleKey]?.state) {
      case 'active':
      case 'grace':
        return true
      case 'read_only':
        return permission.endsWith('.read')
      default:
        return false
    }
  })
}

export const ROLE_LABEL: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  member: 'Miembro',
}