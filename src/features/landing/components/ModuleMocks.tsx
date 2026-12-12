import { ATTENTION, statusLook } from '@/features/agenda/utils/agendaColors'
import type { AvailableModule } from '../data/businessProfiles'
import { cn } from '@/lib/utils'

/** Ilustraciones de cada módulo con datos de ejemplo (no son la aplicación real): van ocultas para el lector de pantalla. */
const frame = 'rounded-2xl border bg-card p-4 shadow-sm'
const line = 'flex items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2.5 text-sm'
const badge = 'rounded-full border px-2 py-0.5 text-xs font-medium'

function Facturacion() {
  return (
    <div className={cn(frame, 'space-y-2')}>
      <p className="text-sm font-semibold">Documento de venta</p>
      <div className={line}><span>Shampoo 250 ml</span><span className="text-muted-foreground">×2</span></div>
      <div className={line}><span>Tinte castaño</span><span className="text-muted-foreground">×1</span></div>
      <div className="flex flex-wrap gap-2 pt-1">
        <span className={cn(badge, ATTENTION.badge)}>Cobro parcial</span>
        <span className={cn(badge, 'text-muted-foreground')}>Nota de crédito disponible</span>
      </div>
    </div>
  )
}

function Clientes() {
  return (
    <div className={cn(frame, 'space-y-2')}>
      {['María Soto', 'Pedro Rojas', 'Ana Vera'].map((name) => (
        <div key={name} className={line}>
          <span className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-full bg-muted text-xs font-semibold">{name.split(' ').map((w) => w[0]).join('')}</span>
            {name}
          </span>
          <span className="text-xs text-muted-foreground">+56 9 ···· ····</span>
        </div>
      ))}
    </div>
  )
}

function Inventario() {
  const rows = [
    { name: 'Shampoo 250 ml', stock: 'Stock 18', width: 'w-3/4', low: false },
    { name: 'Tinte castaño', stock: 'Stock 6', width: 'w-1/3', low: false },
    { name: 'Mascarilla', stock: 'Stock 2', width: 'w-[10%]', low: true },
  ]
  return (
    <div className={cn(frame, 'space-y-2')}>
      {rows.map((row) => (
        <div key={row.name} className="rounded-lg border bg-background px-3 py-2.5 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>{row.name}</span>
            {row.low ? <span className={cn(badge, ATTENTION.badge)}>Stock bajo</span> : <span className="text-xs text-muted-foreground">{row.stock}</span>}
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-muted"><div className={cn('h-full rounded-full', row.width, row.low ? 'bg-amber-500' : 'bg-foreground/70')} /></div>
        </div>
      ))}
    </div>
  )
}

function Agenda() {
  const done = statusLook('completed')
  const noShow = statusLook('no_show')
  return (
    <div className={cn(frame, 'space-y-2')}>
      <p className="text-sm font-semibold">Jueves 10 de diciembre</p>
      <div className={cn(line, 'border-l-4 border-l-blue-500')}><span><b>09:00</b> Corte · María</span><span className="text-xs text-muted-foreground">Pendiente</span></div>
      <div className={cn(line, done?.card)}><span><b>10:00</b> Control · Pedro</span><span className={cn(badge, done?.badge)}>Atendida</span></div>
      <div className={cn(line, ATTENTION.ring)}><span><b>11:30</b> Color · Ana</span><span className={cn(badge, ATTENTION.badge)}>Cruce de horario</span></div>
      <div className={cn(line, noShow?.card)}><span><b>12:30</b> Limpieza · Luis</span><span className={cn(badge, noShow?.badge)}>No asistió</span></div>
      <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">Recordatorio: abre WhatsApp con el mensaje escrito</p>
    </div>
  )
}

function Reportes() {
  return (
    <div className={frame}>
      <p className="mb-3 text-sm font-semibold">Reporte del mes</p>
      <div className="flex h-28 items-end gap-3">
        {['h-1/2', 'h-4/5', 'h-3/5', 'h-full', 'h-[88%]'].map((height, i) => (
          <span key={i} className={cn('flex-1 rounded-t bg-foreground/80', height)} />
        ))}
      </div>
      <div className="mt-4 flex gap-2 text-sm font-medium">
        <span className="rounded-md border px-3 py-1.5">PDF</span>
        <span className="rounded-md border px-3 py-1.5">Excel</span>
      </div>
    </div>
  )
}

const MOCKS: Record<AvailableModule, () => React.JSX.Element> = { Facturación: Facturacion, Clientes, Inventario, Agenda, Reportes }

export function ModuleMock({ name }: { name: AvailableModule }) {
  const Mock = MOCKS[name]
  return (
    <div aria-hidden>
      <Mock />
    </div>
  )
}
