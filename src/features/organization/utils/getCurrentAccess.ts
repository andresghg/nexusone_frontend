import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import type { Permission } from '@/types/navigation'
import { organizationRepository } from '../services/OrganizationRepository'
import { buildModuleAccessMap } from '@/features/subscriptions/utils/moduleAccessMap'
import { resolvePermissionsWithAccess } from '../permissions'
import { getActiveOrganization } from './getActiveOrganization'

export const getCurrentAccess = cache(async (slug: string) => {
  const { user, organization } = await getActiveOrganization(slug)
  const moduleRecords = await organizationRepository.findModules(organization.id)
  const permissions = resolvePermissionsWithAccess(organization.role, buildModuleAccessMap(moduleRecords, new Date()))
  return { user, organization, permissions, moduleRecords }
})

export async function requirePermission(slug: string, permission: Permission) {
  const { permissions } = await getCurrentAccess(slug)
  if (!permissions.includes(permission)) redirect(`/dashboard/${slug}`)
}