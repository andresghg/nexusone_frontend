import { billingSettingsRepository } from '@/features/billing/services/BillingSettingsRepository'
import { DEFAULT_BILLING_SETTINGS } from '@/features/billing/types/billing'
import { todayInTimezone } from '@/features/billing/utils/dates'
import { getCurrentAccess, requirePermission } from '@/features/organization/utils/getCurrentAccess'
import { AgendaView } from '@/features/agenda/components/AgendaView'
import { agendaService } from '@/features/agenda/services/AgendaService'
import { parseAgendaParams, rangeFor } from '@/features/agenda/utils/agendaParams'
import { DEFAULT_HOURS } from '@/features/agenda/utils/workingHours'
import { utcToLocal } from '@/features/agenda/utils/zonedTime'

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ vista?: string; fecha?: string; profesional?: string }>
}) {
  const { slug } = await params
  const raw = await searchParams
  await requirePermission(slug, 'gestion.agenda.read')

  // La empresa sale del slug ya validado contra la membresía, nunca del cliente
  const { user, organization, permissions } = await getCurrentAccess(slug)
  const settings = (await billingSettingsRepository.find(organization.id)) ?? DEFAULT_BILLING_SETTINGS

  const now = new Date()
  const today = todayInTimezone(now, settings.timezone)
  const query = parseAgendaParams(raw, today)
  const range = rangeFor(query.mode, query.date)

  const [list, resources, hours] = await Promise.all([
    agendaService.list(user.id, { organizationId: organization.id, from: range.from, to: range.to, resourceId: query.resource }),
    agendaService.listResources(user.id, organization.id, true),
    agendaService.getHours(user.id, organization.id),
  ])

  return (
    <AgendaView
      organizationId={organization.id}
      basePath={`/dashboard/${slug}/gestion/agenda`}
      params={query}
      today={today}
      nowTime={utcToLocal(now, settings.timezone).time}
      nowIso={now.toISOString()}
      timezone={settings.timezone}
      locale={settings.locale}
      appointments={'appointments' in list ? list.appointments : []}
      conflictIds={'appointments' in list ? list.conflictIds : []}
      resources={'resources' in resources ? resources.resources : []}
      hours={'hours' in hours ? hours.hours : DEFAULT_HOURS}
      canEdit={permissions.includes('gestion.agenda.write')}
      canPickCustomers={permissions.includes('pos.clientes.read')}
      loadError={'error' in list ? list.error : undefined}
    />
  )
}
