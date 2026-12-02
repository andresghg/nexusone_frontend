/**
 * Módulos que ya se pueden usar hoy. Tiene que coincidir con la navegación real: un test lo comprueba, así la landing
 * no promete nada que el producto todavía marca como "Pronto".
 */
export const AVAILABLE_MODULES = ['Facturación', 'Clientes', 'Inventario', 'Agenda', 'Reportes'] as const
export type AvailableModule = (typeof AVAILABLE_MODULES)[number]

export type ProfileModule = { name: string; kind: 'available' | 'custom' }

export type BusinessProfile = {
  id: string
  label: string
  modules: ProfileModule[]
  /** Qué ve la persona sobre su negocio: lo que ya existe o lo que se construiría. */
  caption: string
}

const have = (name: AvailableModule): ProfileModule => ({ name, kind: 'available' })
const custom = (name: string): ProfileModule => ({ name, kind: 'custom' })

// La primera es la que se ve al cargar: muestra de entrada la idea (un módulo que hoy no existe)
export const BUSINESS_PROFILES: BusinessProfile[] = [
  {
    id: 'clinica',
    label: 'Clínica',
    modules: [have('Agenda'), have('Clientes'), custom('Historial de atenciones'), have('Facturación')],
    caption: 'La agenda y los clientes ya existen. El historial de atenciones no: se desarrolla como módulo y aparece en tu menú.',
  },
  {
    id: 'peluqueria',
    label: 'Peluquería',
    modules: [have('Agenda'), have('Clientes'), have('Inventario'), custom('Comisiones por profesional')],
    caption: 'Las citas de cada profesional y el stock ya funcionan. Calcular comisiones no existe todavía: se construye según cómo las pagues.',
  },
  {
    id: 'taller',
    label: 'Taller',
    modules: [custom('Órdenes de trabajo'), have('Clientes'), have('Inventario'), have('Facturación')],
    caption: 'Un taller trabaja con órdenes de trabajo: si tu proceso las necesita, se desarrollan a tu manera.',
  },
  {
    id: 'distribuidora',
    label: 'Distribuidora',
    modules: [custom('Rutas de reparto'), have('Inventario'), have('Facturación'), have('Reportes')],
    caption: 'Planificar rutas de reparto no existe todavía: se construye según cómo reparte tu empresa.',
  },
  {
    id: 'tienda',
    label: 'Tienda',
    modules: [have('Facturación'), have('Inventario'), have('Clientes'), have('Reportes')],
    caption: 'Para vender, controlar el stock y revisar cuánto te deben, ya está todo. No hace falta construir nada.',
  },
]
