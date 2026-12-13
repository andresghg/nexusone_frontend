import type { ReactNode } from 'react'
import { AppToaster } from '@/shared/components/AppToaster'
import { DashboardShell, type ShellDeferred } from '@/shared/components/navigation/DashboardShell'
import { getCurrentAccess } from '@/features/organization/utils/getCurrentAccess'
import { ROLE_LABEL } from '@/features/organization/permissions'
import { organizationRepository } from '@/features/organization/services/OrganizationRepository'
import { creationStatusFrom } from '@/features/organization/services/OrganizationService'
import { productService } from '@/features/inventory/services/ProductService'
import { profileService } from '@/features/profile/services/ProfileService'
import { notificationService } from '@/features/notifications/services/NotificationService'
import { buildNotifications } from '@/features/notifications/utils/buildNotifications'
import { buildSubscriptionAlerts } from '@/features/subscriptions/utils/subscriptionAlerts'
import { buildSubscriptionOverview } from '@/features/subscriptions/utils/subscriptionOverview'
import type { CurrentUser } from '@/shared/types/CurrentUser'

export default async function OrganizationLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params

  // Usuario autenticado, organización actual y permisos.
  const { user, organization, permissions, moduleRecords } =
    await getCurrentAccess(slug)

  // Lo imprescindible para pintar el menú, en paralelo.
  const [organizations, profile] = await Promise.all([
    organizationRepository.findAllByUserId(user.id),
    profileService.getByUserId(user.id),
  ])

  // Lo demás (insignia de stock bajo y avisos de la campana) NO se espera: se manda por streaming y el shell lo
  // muestra cuando llega. Si falla, el menú funciona igual, sin insignia ni avisos.
  const basePath = `/dashboard/${slug}`
  const deferred = Promise.all([
    productService.getLowStockCount(user.id, organization.id),
    notificationService.dueSummary(user.id, organization.id),
  ])
    .then(([lowStockCount, due]) => ({
      lowStockCount,
      notifications: buildNotifications({ basePath, lowStockCount, due }),
    }))
    .catch((error): ShellDeferred => {
      console.error('[layout] no se pudieron calcular los avisos del menú', error)
      return { lowStockCount: 0, notifications: [] }
    })

  const creation = creationStatusFrom(organizations)

  const metadataName = typeof user.user_metadata.full_name === 'string' ? user.user_metadata.full_name : undefined

  const currentUser: CurrentUser = {
    name:
      profile?.fullName ??
      metadataName ??
      user.email?.split('@')[0] ??
      'Usuario',
    email: user.email ?? '',
    avatarUrl: profile?.avatarUrl ?? null,
    roleLabel: ROLE_LABEL[organization.role] ?? organization.role,
  }

  // Estado de la suscripción: avisos de gracia, solo lectura o pago por vencer
  const subscriptionAlerts = buildSubscriptionAlerts(buildSubscriptionOverview(moduleRecords, new Date()), {
    basePath: `/dashboard/${slug}`,
    canPay: organization.role === 'owner',
    canView: permissions.includes('config.suscripcion.read'),
  })

  return (
    <>
      <DashboardShell
        slug={slug}
        permissions={permissions}
        organizations={organizations.map((org) => ({
          slug: org.slug,
          name: org.name,
          roleLabel: ROLE_LABEL[org.role] ?? org.role,
        }))}
        canCreateOrganization={creation.allowed}
        currentUser={currentUser}
        deferred={deferred}
        subscriptionAlerts={subscriptionAlerts}
      >
        {children}
      </DashboardShell>
      <AppToaster />
    </>
  )
}
