// Cálculos del reporte de productos. Seguros para el cliente (sin imports de servidor).

/** Porcentaje de una parte sobre el todo con un decimal ("12,3 %"); 0 si no hay todo. */
export const sharePercent = (part: number, whole: number): number =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0

/** Precio medio de lo vendido, redondeado a los decimales de la moneda; 0 si no se vendió nada. */
export function averagePrice(total: number, quantity: number, decimals: number): number {
  if (!(quantity > 0)) return 0
  const factor = 10 ** decimals
  return Math.round((total / quantity) * factor) / factor
}

export type Change =
  | { kind: 'new' } // antes no se vendía
  | { kind: 'same' }
  | { kind: 'up' | 'down'; percent: number } // entero, siempre positivo

/** Cómo cambió una cifra respecto del período anterior. */
export function changeBetween(current: number, previous: number): Change {
  if (!(previous > 0)) return current > 0 ? { kind: 'new' } : { kind: 'same' }
  const percent = Math.round(((current - previous) / previous) * 100)
  if (percent === 0) return { kind: 'same' }
  return percent > 0 ? { kind: 'up', percent } : { kind: 'down', percent: Math.abs(percent) }
}

/** El cambio en palabras: "12 % más que antes", "Nuevo en el período", "Sin cambios". */
export function changeText(change: Change): string {
  switch (change.kind) {
    case 'new':
      return 'No se vendía en el período anterior'
    case 'same':
      return 'Sin cambios frente al período anterior'
    case 'up':
      return `${change.percent} % más que el período anterior`
    case 'down':
      return `${change.percent} % menos que el período anterior`
  }
}
