import { COLOR_LEGEND } from '../utils/agendaColors'

/** Qué significa cada color de la agenda. Cada uno lleva su texto: el color solo nunca basta. */
export function ColorLegend() {
  return (
    <ul aria-label="Significado de los colores" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {COLOR_LEGEND.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`size-2.5 rounded-full ${item.swatch}`} />
          {item.label}
        </li>
      ))}
    </ul>
  )
}
