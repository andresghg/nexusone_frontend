import { DEFAULT_DISPLAY_FORMAT } from '@/features/billing/types/billing'
import type {
  AgendaReport, PaymentsReport, ReceivablesReport, SalesPoint, SalesReport, TopProductsReport } from '../types/report'

// Datos de ejemplo para las pruebas de las pantallas de reportes (no es un test: no tiene sufijo .test)
export const display = DEFAULT_DISPLAY_FORMAT

const point = (over: Partial<SalesPoint> & { bucket: string }): SalesPoint => ({
  documents: 0, invoicedTotal: 0, invoicedSubtotal: 0, creditNotes: 0, creditedTotal: 0, creditedSubtotal: 0, netTotal: 0, netSubtotal: 0, ...over,
})

export const salesReport = (over: Partial<SalesReport> = {}): SalesReport => ({
  range: { from: '2026-11-20', to: '2026-11-23' },
  granularity: 'day',
  display,
  points: [
    point({ bucket: '2026-11-20', documents: 2, invoicedTotal: 3570, invoicedSubtotal: 3000, netTotal: 3570, netSubtotal: 3000 }),
    point({ bucket: '2026-11-21' }), // sin ventas: no sale en la tabla
    point({ bucket: '2026-11-22', creditNotes: 1, creditedTotal: 1190, creditedSubtotal: 1000, netTotal: -1190, netSubtotal: -1000 }),
    point({ bucket: '2026-11-23', documents: 1, invoicedTotal: 1190, invoicedSubtotal: 1000, netTotal: 1190, netSubtotal: 1000 }),
  ],
  totals: {
    documents: 3, creditNotes: 1, invoicedTotal: 4760, invoicedSubtotal: 4000, creditedTotal: 1190, creditedSubtotal: 1000,
    netTotal: 3570, netSubtotal: 3000, netTax: 570, averageTicket: 1587, collected: 2380,
  },
  ...over,
})

export const emptySales = (): SalesReport =>
  salesReport({
    points: [point({ bucket: '2026-11-20' }), point({ bucket: '2026-11-21' })],
    totals: { documents: 0, creditNotes: 0, invoicedTotal: 0, invoicedSubtotal: 0, creditedTotal: 0, creditedSubtotal: 0, netTotal: 0, netSubtotal: 0, netTax: 0, averageTicket: 0, collected: 0 },
  })

export const productsReport = (over: Partial<TopProductsReport> = {}): TopProductsReport => ({
  range: { from: '2026-11-01', to: '2026-11-23' },
  previousRange: { from: '2026-10-09', to: '2026-10-31' },
  rank: 'revenue',
  display,
  summary: { products: 5, total: 12000, previousTotal: 10000 },
  products: [
    { productId: 'p1', sku: 'COLA', description: 'Cola 1L', unit: 'un', quantity: 4, total: 4760, net: 4000, share: 39.7, averagePrice: 1190, previousQuantity: 2, previousTotal: 2380 },
    { productId: 'p2', sku: 'AGUA', description: 'Agua 500ml', unit: 'un', quantity: 10, total: 4000, net: 3361, share: 33.3, averagePrice: 400, previousQuantity: 12, previousTotal: 4800 },
    { productId: null, sku: null, description: 'Flete', unit: 'un', quantity: 1.5, total: 2000, net: 1681, share: 16.7, averagePrice: 1333, previousQuantity: 0, previousTotal: 0 },
  ],
  unsold: [
    { productId: 'p9', sku: 'VINO', name: 'Vino reserva', unit: 'un', stock: 24, stockValue: 96000 },
    { productId: 'p8', sku: 'SAL', name: 'Sal de mar', unit: 'kg', stock: 5.5, stockValue: 3300 },
  ],
  ...over,
})

export const paymentsReport = (over: Partial<PaymentsReport> = {}): PaymentsReport => ({
  range: { from: '2026-11-01', to: '2026-11-23' },
  display,
  payments: 7,
  total: 85000,
  methods: [
    { method: 'card', payments: 2, amount: 50000 },
    { method: 'transfer', payments: 1, amount: 25000 },
    { method: 'cash', payments: 4, amount: 10000 },
  ],
  ...over,
})

export const receivablesReport = (over: Partial<ReceivablesReport> = {}): ReceivablesReport => ({
  asOf: '2026-11-23',
  display,
  documents: 5,
  total: 6140,
  overdueDocuments: 4,
  overdue: 4950,
  aging: [
    { bucket: 'current', documents: 1, amount: 1190 },
    { bucket: 'd1_30', documents: 1, amount: 1380 },
    { bucket: 'd31_60', documents: 1, amount: 1190 },
    { bucket: 'd61_90', documents: 0, amount: 0 },
    { bucket: 'd90_plus', documents: 2, amount: 2380 },
  ],
  debtors: [
    { customerId: null, name: 'Consumidor final', documents: 2, amount: 2380, oldestDueDate: '2026-08-15' },
    { customerId: 'c1', name: 'Ana Pérez', documents: 1, amount: 1190, oldestDueDate: '2026-12-10' },
    { customerId: 'c2', name: 'Beto Soto', documents: 1, amount: 1380, oldestDueDate: null },
  ],
  ...over,
})

export const agendaReport = (over: Partial<AgendaReport> = {}): AgendaReport => ({
  range: { from: '2026-11-20', to: '2026-11-23' },
  granularity: 'day',
  display,
  totals: {
    total: 11, scheduled: 3, completed: 5, canceled: 2, noShow: 1,
    attendanceRate: 83.3, cancellationRate: 18.2, bookedMinutes: 390, completedMinutes: 240,
  },
  points: [
    { bucket: '2026-11-20', total: 5, scheduled: 0, completed: 4, canceled: 0, noShow: 1 },
    { bucket: '2026-11-21', total: 0, scheduled: 0, completed: 0, canceled: 0, noShow: 0 },
    { bucket: '2026-11-22', total: 5, scheduled: 3, completed: 0, canceled: 2, noShow: 0 },
    { bucket: '2026-11-23', total: 1, scheduled: 0, completed: 1, canceled: 0, noShow: 0 },
  ],
  resources: [
    { resourceId: 'r1', name: 'Ana', total: 7, scheduled: 1, completed: 4, canceled: 1, noShow: 1, bookedMinutes: 270, attendanceRate: 80 },
    { resourceId: 'r2', name: 'Beto <b>Soto</b>', total: 3, scheduled: 1, completed: 1, canceled: 1, noShow: 0, bookedMinutes: 90, attendanceRate: 100 },
    { resourceId: null, name: 'Sin profesional', total: 1, scheduled: 1, completed: 0, canceled: 0, noShow: 0, bookedMinutes: 30, attendanceRate: null },
  ],
  weekdays: [
    { weekday: 1, appointments: 1 }, { weekday: 2, appointments: 0 }, { weekday: 3, appointments: 0 }, { weekday: 4, appointments: 0 },
    { weekday: 5, appointments: 5 }, { weekday: 6, appointments: 0 }, { weekday: 7, appointments: 3 },
  ],
  hours: [{ hour: 9, appointments: 3 }, { hour: 10, appointments: 4 }, { hour: 15, appointments: 2 }],
  ...over,
})
