// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_DISPLAY_FORMAT } from '@/features/billing/types/billing'
import type { AgendaToday } from '@/features/agenda/types/agenda'
import type { DashboardSummary } from '@/features/reports/types/report'
import DashboardPage from './DashboardPage'

afterEach(cleanup)
const BASE = '/dashboard/acme'

const summary = (over: Partial<DashboardSummary> = {}): DashboardSummary => ({
  display: DEFAULT_DISPLAY_FORMAT,
  asOf: '2026-11-23',
  today: { netTotal: 1120, documents: 3 },
  yesterday: { netTotal: 1000 },
  week: { documents: 14 },
  month: { netTotal: 18600, documents: 20, averageTicket: 955 },
  receivables: { total: 6140, overdue: 4950 },
  bestSellers: [],
  ...over,
})

const setup = (over: { summary?: DashboardSummary; inventory?: { activeProducts: number; lowStock: number } | null; canViewReports?: boolean; agenda?: AgendaToday | null } = {}) =>
  render(
    <DashboardPage
      summary={over.summary ?? summary()}
      basePath={BASE}
      inventory={over.inventory === undefined ? { activeProducts: 312, lowStock: 3 } : over.inventory}
      canViewReports={over.canViewReports ?? true}
      agenda={over.agenda}
    />,
  )
const card = (label: string) => screen.getByText(label).closest('li')!

describe('DashboardPage · cifras reales', () => {
  it('muestra las cuatro cifras con la moneda de la empresa y su contexto', () => {
    setup()
    expect(card('Ventas de hoy').textContent).toMatch(/\$\s?1\.120/)
    expect(card('Ventas de hoy').textContent).toMatch(/\+12 % vs\. ayer \(\$\s?1\.000\)/)
    expect(card('Documentos emitidos hoy').textContent).toContain('3')
    expect(card('Documentos emitidos hoy').textContent).toContain('14 documentos en los últimos 7 días')
    expect(card('Ticket promedio del mes').textContent).toMatch(/\$\s?955/)
    expect(card('Ticket promedio del mes').textContent).toMatch(/20 documentos · ventas netas \$\s?18\.600/)
    expect(card('Por cobrar').textContent).toMatch(/\$\s?6\.140/)
  })

  it('ya no quedan las cifras ni la fecha de ejemplo del prototipo', () => {
    setup()
    for (const fake of ['1,284,500', '27,300', '+8 esta semana', 'martes 18 de agosto', 'necesitan reposición\n3']) {
      expect(document.body.textContent).not.toContain(fake)
    }
  })

  it('lo vencido llama la atención con texto, no solo con color', () => {
    setup()
    const detail = within(card('Por cobrar')).getByText(/vencido/)
    expect(detail.textContent).toMatch(/\$\s?4\.950 vencido/)
    expect(detail.className).toContain('text-destructive')
  })

  it('sin nada vencido lo dice y no se pinta de alerta', () => {
    setup({ summary: summary({ receivables: { total: 1000, overdue: 0 } }) })
    const detail = within(card('Por cobrar')).getByText('Nada vencido')
    expect(detail.className).not.toContain('text-destructive')
  })

  it('un día sin ventas no inventa comparaciones', () => {
    setup({ summary: summary({ today: { netTotal: 0, documents: 0 }, yesterday: { netTotal: 0 }, week: { documents: 1 } }) })
    expect(card('Ventas de hoy').textContent).toContain('Todavía sin ventas hoy')
    expect(card('Documentos emitidos hoy').textContent).toContain('1 documento en los últimos 7 días')
  })

  it('el encabezado dice el día real de la empresa', () => {
    setup()
    expect(screen.getByText('Resumen de tu operación — Lunes, 23 de noviembre')).toBeTruthy()
  })

  it('usa la moneda y el idioma de la empresa', () => {
    setup({ summary: summary({ display: { currency: 'USD', currencyDecimals: 2, locale: 'en-US', timezone: 'America/New_York' } }) })
    expect(card('Ventas de hoy').textContent).toContain('$1,120.00')
    expect(screen.getByText('Resumen de tu operación — Monday, November 23')).toBeTruthy()
  })
})

describe('DashboardPage · accesos', () => {
  it('los enlaces llevan a rutas reales de la empresa (antes iban a rutas que no existen)', () => {
    setup()
    expect(screen.getByRole('link', { name: /Nueva factura/ }).getAttribute('href')).toBe(`${BASE}/pos/facturacion/nueva`)
    expect(screen.getByRole('link', { name: /Revisar inventario/ }).getAttribute('href')).toBe(`${BASE}/pos/inventario`)
    expect(screen.getByRole('link', { name: /Ver reportes/ }).getAttribute('href')).toBe(`${BASE}/finanzas/reportes`)
  })

  it('el inventario muestra el stock bajo real y los productos activos', () => {
    setup()
    const link = screen.getByRole('link', { name: /Revisar inventario/ })
    expect(link.textContent).toContain('3 productos necesitan reposición')
    expect(link.textContent).toContain('312 productos activos')
  })

  it('singular y sin stock bajo', () => {
    setup({ inventory: { activeProducts: 1, lowStock: 1 } })
    expect(screen.getByRole('link', { name: /Revisar inventario/ }).textContent).toContain('1 producto necesita reposición')
    expect(screen.getByRole('link', { name: /Revisar inventario/ }).textContent).toContain('1 producto activo')
    cleanup()
    setup({ inventory: { activeProducts: 40, lowStock: 0 } })
    const link = screen.getByRole('link', { name: /Revisar inventario/ })
    expect(link.textContent).toContain('Sin productos con stock bajo')
    expect(within(link).getByText(/Sin productos con stock bajo/).className).not.toContain('text-destructive')
  })

  it('sin permiso de inventario no se ofrece ni se inventan cifras', () => {
    setup({ inventory: null })
    expect(screen.queryByRole('link', { name: /Revisar inventario/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Nueva factura/ })).toBeTruthy()
  })

  it('sin permiso de reportes no aparece el enlace', () => {
    setup({ canViewReports: false })
    expect(screen.queryByRole('link', { name: /Ver reportes/ })).toBeNull()
  })
})

describe('DashboardPage · más vendidos del mes', () => {
  const bestSellers: DashboardSummary['bestSellers'] = [
    { productId: 'p1', sku: 'COLA', description: 'Cola 1L', unit: 'un', quantity: 40, total: 47600, net: 40000 },
    { productId: 'p2', sku: 'AGUA', description: 'Agua 500ml', unit: 'un', quantity: 90, total: 36000, net: 30252 },
    { productId: null, sku: null, description: 'Flete', unit: 'un', quantity: 1.5, total: 2000, net: 1681 },
  ]
  const list = () => within(screen.getByRole('list', { name: 'Productos más vendidos del mes' })).getAllByRole('listitem')

  it('lista los más vendidos en orden, con cantidad e importe', () => {
    setup({ summary: summary({ bestSellers }) })
    expect(screen.getByText('Más vendidos del mes')).toBeTruthy()
    const rows = list()
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toContain('Cola 1L')
    expect(rows[0].textContent).toContain('40 un')
    expect(rows[0].textContent).toMatch(/\$\s?47\.600/)
    expect(rows[2].textContent).toContain('1,5 un') // un concepto libre con decimales
  })

  it('las barras son proporcionales al más vendido y no se leen como dato', () => {
    setup({ summary: summary({ bestSellers }) })
    const widths = list().map((row) => (row.querySelector('[aria-hidden]:last-child > div') as HTMLElement).style.width)
    expect(widths).toEqual(['100%', '76%', '4%']) // 47.600 / 36.000 / 2.000
  })

  it('con permiso de reportes enlaza al reporte de productos', () => {
    setup({ summary: summary({ bestSellers }), canViewReports: true })
    const link = screen.getByRole('link', { name: 'Ver reporte' }) // el de la tarjeta (el del encabezado dice «Ver reportes»)
    expect(link.getAttribute('href')).toBe(`${BASE}/finanzas/reportes?tab=productos`)
  })

  it('sin permiso de reportes no hay enlace al reporte', () => {
    setup({ summary: summary({ bestSellers }), canViewReports: false })
    expect(screen.queryByRole('link', { name: 'Ver reporte' })).toBeNull()
  })

  it('sin ventas en el mes lo dice, sin lista vacía', () => {
    setup({ summary: summary({ bestSellers: [] }) })
    expect(screen.getByText('Aún no hay ventas este mes.')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Productos más vendidos del mes' })).toBeNull()
  })
})

describe('DashboardPage · agenda de hoy', () => {
  const today = (over: Partial<AgendaToday> = {}): AgendaToday => ({
    date: '2026-11-23', total: 6, scheduled: 3, completed: 2, canceled: 1, noShow: 0, pastOpen: 0,
    next: { title: 'Control', startTime: '15:30', endTime: '16:00', resourceName: 'Ana', who: 'María Pérez', inProgress: false },
    ...over,
  })
  const region = () => screen.getByText('Agenda de hoy').closest('[data-slot="card"]') as HTMLElement

  it('sin permiso de agenda no hay tarjeta', () => {
    setup({ agenda: null })
    expect(screen.queryByText('Agenda de hoy')).toBeNull()
  })

  it('muestra cuántas citas hay hoy (sin contar las canceladas) y cómo van', () => {
    setup({ agenda: today() })
    expect(region().textContent).toContain('5 citas')
    expect(region().textContent).toContain('2 atendidas · 3 pendientes · 1 cancelada')
  })

  it('con una sola cita lo dice en singular', () => {
    setup({ agenda: today({ total: 1, scheduled: 1, completed: 0, canceled: 0 }) })
    expect(region().textContent).toContain('1 cita')
    expect(region().textContent).not.toContain('1 citas')
  })

  it('dice cuál es la próxima cita, con quién y con qué profesional', () => {
    setup({ agenda: today() })
    expect(region().textContent).toContain('Próxima')
    expect(region().textContent).toContain('15:30 – 16:00 · Control')
    expect(region().textContent).toContain('María Pérez · Ana')
  })

  it('una cita ya empezada se marca "En curso"', () => {
    setup({ agenda: today({ next: { title: 'Control', startTime: '15:00', endTime: '16:00', resourceName: null, who: null, inProgress: true } }) })
    expect(region().textContent).toContain('En curso')
    expect(region().textContent).not.toContain('Próxima')
  })

  it('si ya no queda nada pendiente lo dice', () => {
    setup({ agenda: today({ next: null, scheduled: 0, completed: 5 }) })
    expect(region().textContent).toContain('Ya no quedan citas pendientes hoy.')
  })

  it('avisa de las citas que ya pasaron sin cerrarse', () => {
    setup({ agenda: today({ pastOpen: 2 }) })
    expect(within(region()).getByRole('note').textContent).toContain('2 citas ya terminaron sin marcar')
  })

  it('con una sola cita sin cerrar concuerda en singular', () => {
    setup({ agenda: today({ pastOpen: 1 }) })
    expect(within(region()).getByRole('note').textContent).toContain('1 cita ya terminó sin marcar')
  })

  it('sin avisos si no hay citas sin cerrar', () => {
    setup({ agenda: today({ pastOpen: 0 }) })
    expect(within(region()).queryByRole('note')).toBeNull()
  })

  it('sin citas hoy lo dice, sin tarjeta de próxima', () => {
    setup({ agenda: today({ total: 0, scheduled: 0, completed: 0, canceled: 0, next: null }) })
    expect(region().textContent).toContain('Sin citas hoy.')
    expect(region().textContent).not.toContain('Próxima')
  })

  it('enlaza a la agenda', () => {
    setup({ agenda: today() })
    expect(within(region()).getByRole('link', { name: /Ver agenda/ }).getAttribute('href')).toBe(`${BASE}/gestion/agenda`)
  })
})

