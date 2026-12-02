export const SITE = {
  name: 'NexusOne', // nombre provisional
  tagline: 'Se adapta a tu empresa',
  description:
    'Sistema de gestión para empresas: factura, agenda citas, controla tu inventario y revisa tus cobros desde hoy. Si tu negocio necesita algo que no existe, lo desarrollamos como un módulo más.',
  /** Correo para pedir un módulo a medida. Vacío = la landing lleva a crear cuenta en vez de abrir el correo. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() ?? '',
} as const
