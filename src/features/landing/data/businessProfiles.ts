/**
 * Módulos que ya se pueden usar hoy. Tiene que coincidir con la navegación real: un test lo comprueba, así la landing
 * no promete nada que el producto todavía marca como "Pronto".
 */
export const AVAILABLE_MODULES = ['Facturación', 'Clientes', 'Inventario', 'Reportes'] as const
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
    modules: [custom('Agenda de pacientes'), have('Clientes'), have('Facturación'), have('Reportes')],
    caption: 'Una consulta vive de su agenda. Hoy no existe en NexusOne: se desarrolla como módulo y aparece en tu menú.',
  },
  {
    id: 'peluqueria',
    label: 'Peluquería',
    modules: [custom('Agenda de citas'), have('Clientes'), have('Inventario'), have('Facturación')],
    caption: 'Las citas y los turnos de cada profesional se construyen como módulo; el resto ya funciona.',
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
