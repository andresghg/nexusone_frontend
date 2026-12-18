import { EXPIRY_WARNING_DAYS } from '../constants'
import type { ModuleOverview, SubscriptionAlert, SubscriptionOverview } from '../types/subscription'

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** "POS", "POS y Gestión", "POS, Gestión y Finanzas" */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

export type AlertAudience = {
  basePath: string // /dashboard/<slug>
  canPay: boolean // el propietario: puede contratar y renovar
  canView: boolean // propietario y administradores: ven la pantalla de suscripción
}

/**
 * Avisos sobre el estado de la suscripción, del más grave al más leve. Cada uno agrupa los módulos que comparten
 * situación; la gracia y el vencimiento próximo cuentan los días del módulo más urgente.
 */
export function buildSubscriptionAlerts(overview: SubscriptionOverview, audience: AlertAudience): SubscriptionAlert[] {
  const { modules } = overview
  const by = (predicate: (m: ModuleOverview) => boolean) => modules.filter(predicate)
  const link = audience.canView
    ? { href: `${audience.basePath}/configuracion/suscripcion`, label: audience.canPay ? 'Renovar' : 'Ver suscripción' }
    : { href: null, label: null }
  const askOwner = audience.canPay ? '' : ' Avisa al propietario de la empresa.'
  const alerts: SubscriptionAlert[] = []

  const readOnly = by((m) => m.state === 'read_only')
  if (readOnly.length > 0) {
    alerts.push({
      id: 'read_only',
      severity: 'critical',
      message: `${joinNames(readOnly.map((m) => m.name))} ${plural(readOnly.length, 'está', 'están')} en solo lectura porque venció el pago: puedes ver y exportar tus datos, pero no crear ni editar.${askOwner}`,
      href: link.href,
      linkLabel: link.label,
    })
  }

  const grace = by((m) => m.state === 'grace')
  if (grace.length > 0) {
    const left = Math.min(...grace.map((m) => m.daysLeft ?? 0))
    alerts.push({
      id: 'grace',
      severity: 'warning',
      message: `El pago de ${joinNames(grace.map((m) => m.name))} venció. Tienes ${left} ${plural(left, 'día', 'días')} para renovar antes de pasar a solo lectura.${askOwner}`,
      href: link.href,
      linkLabel: link.label,
    })
  }

  const expiring = by((m) => m.state === 'active' && m.daysLeft !== null && m.daysLeft <= EXPIRY_WARNING_DAYS)
  if (expiring.length > 0) {
    const left = Math.min(...expiring.map((m) => m.daysLeft ?? 0))
    alerts.push({
      id: 'expiring',
      severity: 'info',
      message: `El pago de ${joinNames(expiring.map((m) => m.name))} vence en ${left} ${plural(left, 'día', 'días')}.${askOwner}`,
      href: link.href,
      linkLabel: link.label,
    })
  }

  if (modules.length > 0 && modules.every((m) => m.state === 'off')) {
    alerts.push({
      id: 'none',
      severity: 'info',
      message: audience.canPay
        ? 'Aún no has activado ningún módulo. Elige los que necesites para empezar.'
        : 'Aún no hay módulos activos en esta empresa. Pide al propietario que los active.',
      href: link.href,
      linkLabel: audience.canPay ? 'Elegir módulos' : link.label,
    })
  }

  return alerts
}
