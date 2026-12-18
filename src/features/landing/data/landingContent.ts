import type { AvailableModule } from './businessProfiles'

/**
 * Lo que la landing cuenta de cada módulo. Solo hechos que el producto ya cumple: `businessProfiles.test.ts` comprueba
 * que los nombres existan en la navegación y no estén como "Pronto".
 */
export type ModuleTourItem = { name: AvailableModule; text: string; points: string[] }

export const MODULE_TOURS: ModuleTourItem[] = [
  {
    name: 'Facturación',
    text: 'Emite documentos de venta, registra cobros completos o parciales y corrige con notas de crédito.',
    points: ['Documentos de venta para tus clientes', 'Cobros completos o parciales', 'Notas de crédito para corregir'],
  },
  {
    name: 'Clientes',
    text: 'Tu cartera de clientes ordenada y lista para usar al vender.',
    points: ['Una ficha por cliente', 'Lista para elegir al vender', 'Con su teléfono, para avisarle de sus citas'],
  },
  {
    name: 'Inventario',
    text: 'Controla el stock, fija un mínimo por producto y recibe un aviso cuando se esté acabando.',
    points: ['El stock de cada producto', 'Un mínimo por producto', 'Aviso cuando se esté acabando'],
  },
  {
    name: 'Agenda',
    text: 'Citas por día y por semana, con profesionales si los necesitas, aviso cuando dos se cruzan y su estado: atendida, cancelada o no asistió.',
    points: ['Citas por día, semana y mes', 'Profesionales, si los necesitas', 'Aviso cuando dos citas se cruzan', 'Recordatorio por WhatsApp con el mensaje ya escrito'],
  },
  {
    name: 'Reportes',
    text: 'Ventas, productos más vendidos, cobros por forma de pago y cuentas por cobrar, con descarga en PDF y Excel.',
    points: ['Ventas y productos más vendidos', 'Cobros por forma de pago', 'Cuentas por cobrar', 'Descarga en PDF y Excel'],
  },
]

export const HOW_IT_STARTS = [
  { title: 'Crea tu cuenta y tu empresa', text: 'Registras tu negocio y entras a tu panel.' },
  { title: 'Activa lo que necesitas', text: 'Cada empresa elige sus módulos y los paga por separado.' },
  { title: 'Empieza a usarlo', text: 'Suma otros módulos cuando los necesites, o pídenos uno a medida.' },
] as const

export const FAQ = [
  { q: '¿Tengo que contratar todos los módulos?', a: 'No. Cada empresa activa solo los que necesita y los paga por separado: no cargas con lo que no usas.' },
  {
    q: '¿Cómo funcionan los recordatorios de la agenda?',
    a: 'En cada cita por avisar se abre WhatsApp con el mensaje ya escrito y tú lo envías. La cita queda marcada como avisada. No se envían solos.',
  },
  { q: '¿Qué pasa si trabajo con varios profesionales?', a: 'Cada profesional tiene su color en la agenda, y el sistema te avisa cuando dos citas se cruzan.' },
  { q: '¿Puedo descargar mis reportes?', a: 'Sí, en PDF y en Excel.' },
  {
    q: '¿Qué es un módulo a medida?',
    a: 'Algo que el sistema todavía no tiene, como las órdenes de trabajo de un taller. Lo conversamos, se desarrolla y aparece en tu menú junto a los demás.',
  },
] as const

/** Las secciones de la página, para el menú del celular y el pie. */
export const SECTION_LINKS = [
  { href: '#hoy', label: 'Qué incluye' },
  { href: '#como-funciona', label: 'Cómo empezar' },
  { href: '#a-medida', label: 'A medida' },
  { href: '#preguntas', label: 'Preguntas' },
] as const
