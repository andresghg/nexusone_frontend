import { ArrowDownRight, ArrowUpRight, Minus, Sparkles } from 'lucide-react'
import { formatMoney } from '@/features/billing/utils/formatMoney'
import { formatStock } from '@/features/inventory/utils/format'
import { cn } from '@/lib/utils'
import type { RankedProduct, TopProductsReport } from '../types/report'
import { changeBetween, changeText, type Change } from '../utils/productsMath'
import { calendarDate } from '../utils/reportFormat'
import { EmptyReport } from './EmptyReport'
import { KpiCard } from './KpiCard'

const CHANGE_ICON = { up: ArrowUpRight, down: ArrowDownRight, same: Minus, new: Sparkles } as const

/** Cómo cambió respecto del período anterior: ícono + texto (el color solo refuerza, nunca es lo único). */
function ChangeBadge({ change }: { change: Change }) {
  const Icon = CHANGE_ICON[change.kind]
  const label = change.kind === 'up' || change.kind === 'down' ? `${change.percent} %` : change.kind === 'new' ? 'Nuevo' : 'Igual'
  return (
    <span
      title={changeText(change)}
      className={cn(
        'inline-flex items-center gap-0.5 text-xs font-medium tabular-nums',
        change.kind === 'up' && 'text-emerald-600 dark:text-emerald-400',
        change.kind === 'down' && 'text-destructive',
        (change.kind === 'same' || change.kind === 'new') && 'text-muted-foreground',
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      <span aria-hidden>{label}</span>
      <span className="sr-only">{changeText(change)}</span>
    </span>
  )
}

export function ProductsTab({ report }: { report: TopProductsReport }) {
  const { display, products, rank, summary, unsold, previousRange } = report
  const money = (value: number) =>
    formatMoney(value, { currency: display.currency, locale: display.locale, decimals: display.currencyDecimals })

  if (products.length === 0) {
    return (
      <div className="space-y-6">
        <EmptyReport title="Sin productos vendidos en este período">
          No hay ventas en estas fechas, o lo vendido quedó totalmente acreditado con notas de crédito.
        </EmptyReport>
        <UnsoldList unsold={unsold} display={display} />
      </div>
    )
  }

  // La barra es solo una ayuda visual: el número exacto siempre está escrito al lado
  const measure = (product: RankedProduct) => (rank === 'quantity' ? product.quantity : product.total)
  const previousMeasure = (product: RankedProduct) => (rank === 'quantity' ? product.previousQuantity : product.previousTotal)
  const max = Math.max(...products.map(measure))
  const topThreeShare = Math.round(products.slice(0, 3).reduce((sum, product) => sum + product.share, 0) * 10) / 10
  const totalChange = changeBetween(summary.total, summary.previousTotal)
  const previousLabel = `${calendarDate(previousRange.from, display.locale)} al ${calendarDate(previousRange.to, display.locale)}`

  return (
    <div className="space-y-6">
      <dl className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          label="Importe vendido"
          value={money(summary.total)}
          featured
          detail={
            <span className="inline-flex flex-wrap items-center gap-1">
              <ChangeBadge change={totalChange} />
              <span>vs {previousLabel}</span>
            </span>
          }
        />
        <KpiCard label="Productos vendidos" value={String(summary.products)} detail="Distintos, con impuesto incluido" />
        <KpiCard
          label="Concentración"
          value={`${String(topThreeShare).replace('.', ',')} %`}
          detail={`Los ${Math.min(3, products.length)} primeros de la lista sobre el total vendido`}
        />
      </dl>

      <section aria-labelledby="top-products-heading" className="space-y-3">
        <div>
          <h2 id="top-products-heading" className="text-sm font-semibold">
            {rank === 'quantity' ? 'Más vendidos por cantidad' : 'Más vendidos por importe'}
          </h2>
          <p className="text-xs text-muted-foreground">
            Descuentan lo acreditado con notas de crédito. Importes con impuesto. La variación compara con el período anterior de igual duración.
          </p>
        </div>

        <ol aria-label="Productos más vendidos" className="divide-y rounded-lg border">
          {products.map((product, index) => (
            <li key={product.productId ?? `libre-${product.description}`} className="space-y-2 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span aria-hidden className="w-5 shrink-0 pt-0.5 text-right text-xs tabular-nums text-muted-foreground">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium">{product.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {product.sku ?? 'Concepto libre'} · {formatStock(product.quantity, display)} {product.unit} · precio medio {money(product.averagePrice)}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 space-y-0.5 text-right">
                  <p className="font-medium tabular-nums">{money(product.total)}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {String(product.share).replace('.', ',')} % de las ventas
                  </p>
                  <ChangeBadge change={changeBetween(measure(product), previousMeasure(product))} />
                </div>
              </div>
              <div aria-hidden className="ml-8 h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${max > 0 ? Math.max(2, Math.round((measure(product) / max) * 100)) : 0}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      </section>

      <UnsoldList unsold={unsold} display={display} />
    </div>
  )
}

/** Productos con stock que no se vendieron en el período: plata detenida en bodega. */
function UnsoldList({ unsold, display }: { unsold: TopProductsReport['unsold']; display: TopProductsReport['display'] }) {
  if (unsold.length === 0) return null
  const money = (value: number) =>
    formatMoney(value, { currency: display.currency, locale: display.locale, decimals: display.currencyDecimals })

  return (
    <section aria-labelledby="unsold-heading" className="space-y-3">
      <div>
        <h2 id="unsold-heading" className="text-sm font-semibold">
          Con stock y sin ventas en el período
        </h2>
        <p className="text-xs text-muted-foreground">
          Productos activos con existencias que no se vendieron en estas fechas, de mayor a menor valor en bodega (stock por costo actual).
        </p>
      </div>
      <ul aria-label="Productos con stock sin ventas" className="divide-y rounded-lg border">
        {unsold.map((product) => (
          <li key={product.productId} className="flex items-start justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="font-medium">{product.name}</p>
              <p className="text-xs text-muted-foreground">
                {product.sku} · {formatStock(product.stock, display)} {product.unit} en stock
              </p>
            </div>
            <p className="shrink-0 text-right text-sm font-medium tabular-nums">{money(product.stockValue)}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
