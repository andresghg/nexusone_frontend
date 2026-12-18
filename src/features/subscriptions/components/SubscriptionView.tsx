'use client'

import { useMemo, useState, useTransition } from 'react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { formatMoney } from '@/features/billing/utils/formatMoney'
import { startCheckoutAction } from '../action/payment-action'
import { MAX_MONTHS } from '../constants'
import type { ModuleOverview, SubscriptionOverview } from '../types/subscription'
import { buildQuote } from '../utils/quote'

const PERIODS = [1, 3, 6, 12].filter((months) => months <= MAX_MONTHS)

type Props = {
  organizationId: string
  overview: SubscriptionOverview
  canPay: boolean
  locale: string
  timezone: string
}

const STATE_BADGE: Record<ModuleOverview['state'], { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  active: { label: 'Activo', variant: 'default' },
  grace: { label: 'En gracia', variant: 'secondary' },
  read_only: { label: 'Solo lectura', variant: 'destructive' },
  off: { label: 'No contratado', variant: 'outline' },
}

export function SubscriptionView({ organizationId, overview, canPay, locale, timezone }: Props) {
  const date = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: timezone }).format(new Date(iso))
    } catch {
      return iso.slice(0, 10)
    }
  }
  const money = (value: number) =>
    formatMoney(value, { currency: overview.currency, locale, decimals: overview.currencyDecimals })
  const days = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`

  const detail = (m: ModuleOverview): string => {
    switch (m.state) {
      case 'active':
        if (m.unlimited || !m.paidUntil) return 'Sin vencimiento'
        return `Pagado hasta el ${date(m.paidUntil)}${m.daysLeft !== null && m.daysLeft <= 7 ? ` · quedan ${days(m.daysLeft)}` : ''}`
      case 'grace':
        return `Venció el ${date(m.paidUntil ?? '')}. Quedan ${days(m.daysLeft ?? 0)} de gracia, hasta el ${date(m.graceEndsAt ?? '')}`
      case 'read_only':
        return `Venció el ${date(m.paidUntil ?? '')}. Puedes ver y exportar tus datos, pero no crear ni editar`
      default:
        return 'Aún no está activo en esta empresa'
    }
  }

  // Se propone contratar o renovar lo que necesita atención; lo ya pagado queda sin marcar (renovar antes es opcional)
  const [selected, setSelected] = useState<string[]>(() =>
    overview.modules.filter((m) => !m.unlimited && m.state !== 'active').map((m) => m.key),
  )
  const [months, setMonths] = useState(1)
  const [error, setError] = useState('')
  const [paying, startPaying] = useTransition()

  const quote = useMemo(() => buildQuote({ modules: selected, months }), [selected, months])
  const pay = () =>
    startPaying(async () => {
      setError('')
      const result = await startCheckoutAction({ organizationId, modules: selected, months })
      if (result.error) setError(result.error)
      else window.location.assign(result.checkoutUrl) // a la página de pago del proveedor
    })
  const toggle = (key: string) => setSelected((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]))

  return (
    <div className="space-y-6">
      <section aria-labelledby="modules-heading" className="space-y-3">
        <h2 id="modules-heading" className="text-sm font-semibold">
          Módulos
        </h2>
        <ul className="divide-y rounded-lg border">
          {overview.modules.map((m) => {
            const badge = STATE_BADGE[m.state]
            const inputId = `module-${m.key}`
            return (
              <li key={m.key} className="flex items-start gap-3 p-4">
                {canPay && (
                  <input
                    id={inputId}
                    type="checkbox"
                    className="mt-1 size-4 accent-primary"
                    checked={selected.includes(m.key)}
                    disabled={m.unlimited}
                    onChange={() => toggle(m.key)}
                    aria-describedby={`${inputId}-detail`}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={canPay ? inputId : undefined} className="font-medium">
                      {m.name}
                    </label>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{m.description}</p>
                  <p id={`${inputId}-detail`} className="text-sm">
                    {detail(m)}
                  </p>
                </div>
                <p className="shrink-0 text-right text-sm tabular-nums">
                  {money(m.monthlyPrice)}
                  <span className="block text-xs text-muted-foreground">al mes</span>
                </p>
              </li>
            )
          })}
        </ul>
      </section>

      {canPay ? (
        <section aria-labelledby="payment-heading" className="space-y-3 rounded-lg border p-4">
          <h2 id="payment-heading" className="text-sm font-semibold">
            Contratar o renovar
          </h2>

          <div className="flex items-center gap-3">
            <label htmlFor="months" className="text-sm">
              Período
            </label>
            <select
              id="months"
              value={months}
              onChange={(event) => setMonths(Number(event.target.value))}
              className="h-9 rounded-md border bg-background px-2 text-sm"
            >
              {PERIODS.map((value) => (
                <option key={value} value={value}>
                  {value === 1 ? '1 mes' : `${value} meses`}
                </option>
              ))}
            </select>
          </div>

          {'quote' in quote ? (
            <dl className="space-y-1 text-sm">
              {quote.quote.lines.map((line) => (
                <div key={line.module} className="flex justify-between gap-3">
                  <dt>
                    {line.name}
                    {line.months > 1 ? ` · ${line.months} meses` : ''}
                  </dt>
                  <dd className="tabular-nums">{money(line.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t pt-2 font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">{money(quote.quote.total)}</dd>
              </div>
            </dl>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {quote.error}
            </p>
          )}

          <div className="space-y-1">
            <Button onClick={pay} disabled={'error' in quote || paying}>
              {paying ? 'Redirigiendo…' : 'Pagar'}
            </Button>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <p className="text-xs text-muted-foreground">Te llevaremos a la página de pago y volverás aquí al terminar.</p>
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Solo el propietario de la empresa puede contratar o renovar módulos.</p>
      )}
    </div>
  )
}
