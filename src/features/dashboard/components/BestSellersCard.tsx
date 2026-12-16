import { ArrowRight } from 'lucide-react'
import { formatMoney } from '@/features/billing/utils/formatMoney'
import { formatStock } from '@/features/inventory/utils/format'
import type { DashboardSummary } from '@/features/reports/types/report'
import { AppLink } from '@/lib/router-adapter'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'

type Props = {
  summary: Pick<DashboardSummary, 'bestSellers' | 'display'>
  /** Enlace al reporte de productos del mes; null si no tiene permiso de reportes. */
  reportHref: string | null
}

/** Los productos que más se han vendido en el mes en curso, por importe. */
export function BestSellersCard({ summary, reportHref }: Props) {
  const { display, bestSellers } = summary
  const money = (value: number) =>
    formatMoney(value, { currency: display.currency, locale: display.locale, decimals: display.currencyDecimals })
  const max = Math.max(0, ...bestSellers.map((product) => product.total))

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Más vendidos del mes</CardTitle>
        {reportHref && (
          <AppLink
            href={reportHref}
            className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
          >
            Ver reporte
            <ArrowRight className="size-3.5" aria-hidden />
          </AppLink>
        )}
      </CardHeader>
      <CardContent>
        {bestSellers.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay ventas este mes.</p>
        ) : (
          <ol aria-label="Productos más vendidos del mes" className="space-y-3">
            {bestSellers.map((product, index) => (
              <li key={product.productId ?? `libre-${product.description}`} className="space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <span aria-hidden className="w-4 shrink-0 pt-0.5 text-right text-xs tabular-nums text-muted-foreground">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{product.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatStock(product.quantity, display)} {product.unit}
                      </p>
                    </div>
                  </div>
                  <p className="shrink-0 text-sm font-medium tabular-nums">{money(product.total)}</p>
                </div>
                <div aria-hidden className="ml-6 h-1 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${max > 0 ? Math.max(2, Math.round((product.total / max) * 100)) : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
