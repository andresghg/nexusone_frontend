import 'server-only'
import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import type { Permission } from '@/types/navigation'
import { accessService } from '../services/AccessService'
import { getActiveOrganization } from './getActiveOrganization'

// Mismo resultado de `accessService.resolve` que luego reutilizan los services (`authorize`): una sola vez por request.
export const getCurrentAccess = cache(async (slug: string) => {
  const { user, organization } = await getActiveOrganization(slug)
  const access = await accessService.resolve(user.id, organization.id)
  if (!access) notFound()
  return { user, organization, permissions: access.permissions, moduleRecords: access.modules }
})

export async function requirePermission(slug: string, permission: Permission) {
  const { permissions } = await getCurrentAccess(slug)
  if (!permissions.includes(permission)) redirect(`/dashboard/${slug}`)
}
