import { SITE } from '@/config/site'
import { AppLink } from '@/lib/router-adapter'
import { Button } from '@/shared/components/ui/button'
import { BusinessAdapter } from './BusinessAdapter'

const AVAILABLE_NOW = [
  { name: 'Facturación', text: 'Emite documentos de venta, registra cobros completos o parciales y corrige con notas de crédito.' },
  { name: 'Clientes', text: 'Tu cartera de clientes ordenada y lista para usar al vender.' },
  { name: 'Inventario', text: 'Controla el stock, fija un mínimo por producto y recibe un aviso cuando se esté acabando.' },
  { name: 'Agenda', text: 'Citas por día y por semana, con profesionales si los necesitas, aviso cuando dos se cruzan y su estado: atendida, cancelada o no asistió.' },
  { name: 'Reportes', text: 'Ventas, productos más vendidos, cobros por forma de pago y cuentas por cobrar, con descarga en PDF y Excel.' },
] as const

const STEPS = [
  'Nos cuentas cómo trabaja tu negocio.',
  'Definimos juntos qué debe incluir el módulo.',
  'Lo desarrollamos y aparece en tu menú, junto a los demás.',
] as const

type Props = {
  signedIn: boolean
  /** Correo para pedir un módulo a medida; vacío = lleva a crear cuenta. */
  contactEmail?: string
}

export function Landing({ signedIn, contactEmail = SITE.contactEmail }: Props) {
  const primary = signedIn ? { href: '/dashboard', label: 'Ir a mi panel' } : { href: '/auth/registrar', label: 'Crear mi cuenta' }
  const requestHref = contactEmail
    ? `mailto:${contactEmail}?subject=${encodeURIComponent('Quiero un módulo a medida')}`
    : primary.href

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 md:px-6">
        <AppLink href="/" className="text-lg font-semibold tracking-tight">
          {SITE.name}
        </AppLink>
        <nav aria-label="Principal" className="flex items-center gap-2">
          {!signedIn && (
            <Button asChild variant="ghost">
              <AppLink href="/auth/login">Iniciar sesión</AppLink>
            </Button>
          )}
          <Button asChild>
            <AppLink href={primary.href}>{primary.label}</AppLink>
          </Button>
        </nav>
      </header>

      <main id="main-content">
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-8 md:px-6 lg:grid-cols-[1fr_1fr] lg:items-start lg:gap-14 lg:pt-14">
          <div className="max-w-xl space-y-5">
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight [text-wrap:balance] sm:text-5xl">El sistema de gestión que se adapta a tu empresa</h1>
            <p className="text-lg text-muted-foreground [text-wrap:pretty]">
              Factura, agenda citas, controla tu inventario y revisa tus cobros desde hoy. ¿Tu negocio necesita algo que no existe,
              como las órdenes de trabajo de un taller? Lo desarrollamos como un módulo más.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Button asChild size="lg">
                <AppLink href={primary.href}>{primary.label}</AppLink>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#hoy">Ver qué incluye hoy</a>
              </Button>
            </div>
          </div>
          <BusinessAdapter />
        </section>

        <section id="hoy" aria-labelledby="hoy-titulo" className="border-t bg-muted/30">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 md:px-6 lg:grid-cols-[1fr_1.4fr]">
            <div className="max-w-md space-y-3">
              <h2 id="hoy-titulo" className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Lo que ya puedes usar hoy
              </h2>
              <p className="text-muted-foreground">
                Cada empresa activa solo los módulos que necesita, y los paga por separado: no cargas con lo que no usas.
              </p>
            </div>
            <dl className="divide-y rounded-xl border bg-background">
              {AVAILABLE_NOW.map((item) => (
                <div key={item.name} className="grid gap-1 p-4 sm:grid-cols-[9rem_1fr] sm:gap-4">
                  <dt className="font-medium">{item.name}</dt>
                  <dd className="text-sm text-muted-foreground">{item.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section aria-labelledby="medida-titulo" className="border-t">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 md:px-6 lg:grid-cols-[1fr_1.4fr]">
            <div className="max-w-md space-y-3">
              <h2 id="medida-titulo" className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Lo que no existe, lo construimos
              </h2>
              <p className="text-muted-foreground">
                NexusOne está pensado para crecer con quien lo usa. Si tu empresa trabaja con algo que el sistema no tiene —órdenes
                de trabajo, rutas de reparto, comisiones— se desarrolla como un módulo nuevo.
              </p>
            </div>
            <ol className="divide-y rounded-xl border">
              {STEPS.map((step, index) => (
                <li key={step} className="flex items-center gap-4 p-4">
                  <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FFC83D] text-sm font-semibold text-[#1a1a1a]">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="cierre-titulo" className="border-t bg-foreground text-background">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 md:px-6">
            <h2 id="cierre-titulo" className="max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl">
              Empieza con lo que ya existe y pide lo que te falta
            </h2>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" variant="secondary">
                <AppLink href={primary.href}>{primary.label}</AppLink>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-background/40 bg-transparent text-background hover:bg-background/10 hover:text-background">
                <a href={requestHref}>Cuéntanos qué necesita tu negocio</a>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground md:px-6">
        <p>
          {SITE.name} · {SITE.tagline}
        </p>
        {!signedIn && <AppLink href="/auth/login">Iniciar sesión</AppLink>}
      </footer>
    </div>
  )
}
