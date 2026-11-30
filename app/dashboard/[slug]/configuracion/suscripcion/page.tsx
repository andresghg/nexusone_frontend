import { redirect } from 'next/navigation'
import { billingSettingsRepository } from '@/features/billing/services/BillingSettingsRepository'
import { DEFAULT_BILLING_SETTINGS } from '@/features/billing/types/billing'
import { getCurrentAccess, requirePermission } from '@/features/organization/utils/getCurrentAccess'
import { PaymentResultNotice } from '@/features/subscriptions/components/PaymentResultNotice'
import { SubscriptionView } from '@/features/subscriptions/components/SubscriptionView'
import { paymentService } from '@/features/subscriptions/services/PaymentService'
import { subscriptionService } from '@/features/subscriptions/services/SubscriptionService'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ pago?: string }>
}) {
  const { slug } = await params
  const { pago } = await searchParams
  await requirePermission(slug, 'config.suscripcion.read')

  // El id de la empresa sale del slug ya validado contra la membresía, no del cliente
  const { user, organization } = await getCurrentAccess(slug)
  const view = await subscriptionService.overview(user.id, organization.id)
  if (!view) redirect(`/dashboard/${slug}`)

  // Al volver del proveedor: cómo terminó ESA orden, solo si es de esta empresa
  const paid = pago && UUID.test(pago) ? await paymentService.orderStatus(user.id, organization.id, pago) : null

  // Fechas con el idioma y la zona horaria de la empresa
  const settings = (await billingSettingsRepository.find(organization.id)) ?? DEFAULT_BILLING_SETTINGS

  return (
    <div className="mx-auto max-w-3xl">
      <header className="space-y-1 pb-4">
        <h1 className="text-2xl font-semibold tracking-tight">Suscripción</h1>
        <p className="text-sm text-muted-foreground">
          Los módulos de {organization.name} y hasta cuándo están pagados. El pago es mensual y por empresa: cada empresa
          contrata solo los módulos que necesita.
        </p>
      </header>
      {paid && (
        <div className="pb-4">
          <PaymentResultNotice order={paid} />
        </div>
      )}
      <SubscriptionView organizationId={organization.id} overview={view.overview} canPay={view.canPay} locale={settings.locale} timezone={settings.timezone} />
    </div>
  )
}
