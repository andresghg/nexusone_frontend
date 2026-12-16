import type { DisplayFormat, PaymentMethod } from '@/features/billing/types/billing'

// Reportes de ventas, productos y cuentas por cobrar. Todos los montos están en la moneda de la empresa
// (unidades mayores: pesos, dólares) y todas las fechas son de calendario en la zona horaria de la empresa.

export type Granularity = 'day' | 'month'

/** Rango de fechas de calendario YYYY-MM-DD, ambas inclusive, en la zona horaria de la empresa. */
export type DateRange = { from: string; to: string }

/** Lo que devuelve la base por período: solo sumas, sin interpretar. */
export type SalesBucketRow = {
  bucket: string // 'YYYY-MM-DD' (día) o 'YYYY-MM' (mes)
  documents: number // facturas, recibos y notas de venta emitidas (anuladas no cuentan)
  invoicedTotal: number // con impuesto
  invoicedSubtotal: number // sin impuesto
  creditNotes: number // notas de crédito emitidas
  creditedTotal: number
  creditedSubtotal: number
}

/** Un período del gráfico: lo facturado, lo acreditado y lo que queda (ventas netas). */
export type SalesPoint = SalesBucketRow & {
  netTotal: number // facturado − acreditado, con impuesto (puede ser negativo si se acredita más de lo que se vendió ese día)
  netSubtotal: number // lo mismo, sin impuesto
}

export type SalesTotals = {
  documents: number
  creditNotes: number
  invoicedTotal: number
  invoicedSubtotal: number
  creditedTotal: number
  creditedSubtotal: number
  netTotal: number
  netSubtotal: number
  netTax: number // impuesto neto: netTotal − netSubtotal
  averageTicket: number // facturado / documentos (antes de notas de crédito); 0 si no hubo documentos
  collected: number // cobros registrados en el período (vigentes), por fecha de cobro
}

export type SalesReport = {
  range: DateRange
  granularity: Granularity
  display: DisplayFormat
  points: SalesPoint[] // un punto por día o mes del rango, también los de cero ventas
  totals: SalesTotals
}

export type ProductRank = 'revenue' | 'quantity'

export type TopProduct = {
  productId: string | null // null: concepto libre (sin producto)
  sku: string | null
  description: string
  unit: string
  quantity: number // vendido − acreditado
  total: number // con impuesto, vendido − acreditado
  net: number // sin impuesto, vendido − acreditado
}

/** Un producto del ranking, con lo que lo sitúa: su peso en las ventas, su precio medio y cómo venía antes. */
export type RankedProduct = TopProduct & {
  share: number // % del importe vendido en el período (todos los productos, no solo los de la lista), 1 decimal
  averagePrice: number // importe con impuesto / cantidad
  previousQuantity: number // lo mismo en el período anterior de igual duración (0 si no se vendió)
  previousTotal: number
}

/** Producto con stock que no registra ventas en el período (plata detenida en bodega). */
export type UnsoldProduct = {
  productId: string
  sku: string
  name: string
  unit: string
  stock: number
  stockValue: number // stock × costo actual del producto
}

export type ProductsSummary = {
  products: number // productos distintos vendidos (neto de notas de crédito)
  total: number // importe con impuesto vendido en el período
  previousTotal: number // lo mismo en el período anterior
}

export type TopProductsReport = {
  range: DateRange
  previousRange: DateRange // el período inmediatamente anterior, de igual duración
  rank: ProductRank
  display: DisplayFormat
  summary: ProductsSummary
  products: RankedProduct[]
  unsold: UnsoldProduct[] // los de mayor valor en bodega primero
}

export const AGING_BUCKETS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'] as const
export type AgingBucket = (typeof AGING_BUCKETS)[number]

export const AGING_LABELS: Record<AgingBucket, string> = {
  current: 'Al día',
  d1_30: '1 a 30 días de atraso',
  d31_60: '31 a 60 días',
  d61_90: '61 a 90 días',
  d90_plus: 'Más de 90 días',
}

export type AgingRow = { bucket: AgingBucket; documents: number; amount: number }

export type Debtor = {
  customerId: string | null
  name: string // "Consumidor final" si el documento no tiene cliente
  documents: number
  amount: number
  oldestDueDate: string | null
}

export type ReceivablesReport = {
  asOf: string // la fecha (de calendario, zona de la empresa) con que se calculó el atraso
  display: DisplayFormat
  documents: number
  total: number // por cobrar: total − acreditado − cobrado, solo documentos con saldo
  overdueDocuments: number
  overdue: number // lo que ya venció (fecha de vencimiento anterior a hoy)
  aging: AgingRow[] // siempre los 5 tramos, también los vacíos
  debtors: Debtor[] // los que más deben, de mayor a menor
}

export type PaymentMethodRow = { method: PaymentMethod; payments: number; amount: number }

export type PaymentsReport = {
  range: DateRange
  display: DisplayFormat
  payments: number // cantidad de cobros del período
  total: number // lo cobrado: cobros vigentes (no anulados) con fecha de cobro dentro del período
  methods: PaymentMethodRow[] // solo las formas de pago con cobros, de mayor a menor monto
}

export type DashboardSummary = {
  display: DisplayFormat
  asOf: string // el "hoy" de la empresa (YYYY-MM-DD) con que se calcularon las cifras
  today: { netTotal: number; documents: number }
  yesterday: { netTotal: number }
  week: { documents: number } // los últimos 7 días contando hoy
  month: { netTotal: number; documents: number; averageTicket: number } // del día 1 a hoy
  receivables: { total: number; overdue: number }
  bestSellers: TopProduct[] // los más vendidos del mes por importe (hasta 5)
}

// Lo que se exporta (a Excel o a PDF): el reporte de una pestaña. Vive aquí, y no junto al generador de Excel,
/** Citas por estado. `total` es la suma de los cuatro. */
export type AgendaCounts = { total: number; scheduled: number; completed: number; canceled: number; noShow: number }

/** Citas de un día (o de un mes en rangos largos). */
export type AgendaPoint = AgendaCounts & { bucket: string }

/** Citas de un profesional (o las que no tienen profesional asignado). */
export type AgendaResourceRow = AgendaCounts & {
  resourceId: string | null
  name: string
  bookedMinutes: number // tiempo de las citas no canceladas
  attendanceRate: number | null // % de atendidas entre las que se cerraron (atendidas + no asistió); null si ninguna se cerró
}

export type AgendaWeekdayRow = { weekday: number; appointments: number } // 1 = lunes … 7 = domingo; sin canceladas
export type AgendaHourRow = { hour: number; appointments: number } // hora local de inicio (0–23); sin canceladas

export type AgendaReport = {
  range: DateRange
  granularity: Granularity
  display: DisplayFormat
  totals: AgendaCounts & {
    attendanceRate: number | null // atendidas / (atendidas + no asistió), en %; null si no hay citas cerradas
    cancellationRate: number // canceladas / total, en %
    bookedMinutes: number // tiempo de las citas no canceladas
    completedMinutes: number // tiempo de las atendidas
  }
  points: AgendaPoint[] // todos los períodos del rango, también los sin citas
  resources: AgendaResourceRow[] // más citas primero
  weekdays: AgendaWeekdayRow[] // siempre los siete días
  hours: AgendaHourRow[] // solo las horas con citas, de menor a mayor
}

// para que el navegador pueda usarlo sin traer la librería de planillas.
export type ReportExport =
  | { tab: 'ventas'; report: SalesReport }
  | { tab: 'productos'; report: TopProductsReport }
  | { tab: 'cobros'; report: PaymentsReport }
  | { tab: 'cobrar'; report: ReceivablesReport }
  | { tab: 'agenda'; report: AgendaReport }

export type ReportExportMeta = { companyName: string; generatedAt: Date }

// Lo que muestra la pantalla de una pestaña: el reporte, o el motivo por el que no hay reporte.
export type ReportData = ReportExport | { tab: 'ventas' | 'productos' | 'cobros' | 'cobrar' | 'agenda'; error: string }
