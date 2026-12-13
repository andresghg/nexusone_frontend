import { SITE } from '@/config/site'
import { AppLink } from '@/lib/router-adapter'
import { Button } from '@/shared/components/ui/button'
import { HOW_IT_STARTS, MODULE_TOURS, SECTION_LINKS } from '../data/landingContent'
import { BusinessAdapter } from './BusinessAdapter'
import { Faq } from './Faq'
import { MobileMenu } from './MobileMenu'
import { GuestOnly, PRIMARY_GUEST, PRIMARY_SIGNED_IN, PrimaryLink } from './SessionAware'
import { ModuleMock } from './ModuleMocks'
import { ThemeSwitcher } from './ThemeSwitcher'

const STEPS = [
  'Nos cuentas cómo trabaja tu negocio.',
  'Definimos juntos qué debe incluir el módulo.',
  'Lo desarrollamos y aparece en tu menú, junto a los demás.',
] as const

type Props = {
  /** Si se omite, la página es estática y la sesión se detecta en el navegador. */
  signedIn?: boolean
  /** Correo para pedir un módulo a medida; vacío = lleva a crear cuenta. */
  contactEmail?: string
}

export function Landing({ signedIn, contactEmail = SITE.contactEmail }: Props) {
  const primary = signedIn ? PRIMARY_SIGNED_IN : PRIMARY_GUEST
  const requestHref = contactEmail
    ? `mailto:${contactEmail}?subject=${encodeURIComponent('Quiero un módulo a medida')}`
    : primary.href

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-4 md:px-6">
        <AppLink href="/" className="mr-auto text-lg font-semibold tracking-tight">
          {SITE.name}
        </AppLink>
        <ThemeSwitcher />
        {/* En el celular, un menú que se despliega; desde md, los botones a la vista */}
        <nav aria-label="Principal" className="hidden items-center gap-2 md:flex">
          <GuestOnly signedIn={signedIn}>
            <Button asChild variant="ghost">
              <AppLink href="/auth/login">Iniciar sesión</AppLink>
            </Button>
          </GuestOnly>
          <Button asChild>
            <PrimaryLink signedIn={signedIn} />
          </Button>
        </nav>
        <MobileMenu signedIn={signedIn} />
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
                <PrimaryLink signedIn={signedIn} />
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#hoy">Ver qué incluye hoy</a>
              </Button>
            </div>
          </div>
          <BusinessAdapter />
        </section>

        <section id="hoy" aria-labelledby="hoy-titulo" className="border-t bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-16 md:px-6">
            <div className="max-w-xl space-y-3 pb-6">
              <h2 id="hoy-titulo" className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Lo que ya puedes usar hoy
              </h2>
              <p className="text-muted-foreground">
                Cada empresa activa solo los módulos que necesita, y los paga por separado: no cargas con lo que no usas.
              </p>
            </div>
            <div>
              {MODULE_TOURS.map((tour, index) => (
                <div key={tour.name} className="grid items-center gap-8 border-t py-10 lg:grid-cols-2 lg:gap-16">
                  <div className={index % 2 === 1 ? 'lg:order-2' : undefined}>
                    <h3 className="text-2xl font-semibold tracking-tight">{tour.name}</h3>
                    <p className="mt-2 text-muted-foreground">{tour.text}</p>
                    <ul className="mt-4 space-y-1.5 text-sm">
                      {tour.points.map((point) => (
                        <li key={point} className="flex gap-2">
                          <span aria-hidden className="text-muted-foreground">
                            ✓
                          </span>
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <ModuleMock name={tour.name} />
                </div>
              ))}
            </div>
            <p className="border-t pt-4 text-xs text-muted-foreground">Las pantallas son ilustraciones con datos de ejemplo, no la aplicación real.</p>
          </div>
        </section>

        <section id="como-funciona" aria-labelledby="como-titulo" className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-16 md:px-6">
            <h2 id="como-titulo" className="max-w-xl pb-8 text-3xl font-semibold tracking-tight sm:text-4xl">
              Así se empieza
            </h2>
            <ol className="grid gap-4 md:grid-cols-3">
              {HOW_IT_STARTS.map((step, index) => (
                <li key={step.title} className="rounded-2xl border bg-card p-6">
                  <span aria-hidden className="text-3xl font-semibold text-muted-foreground">
                    {index + 1}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
                  <p className="mt-1 text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="a-medida" aria-labelledby="medida-titulo" className="border-t bg-[#FFC83D] text-[#1a1a1a]">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 md:px-6 lg:grid-cols-[1fr_1.2fr] lg:items-center">
            <div className="max-w-md space-y-3">
              <p className="text-sm font-semibold">A medida</p>
              <h2 id="medida-titulo" className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Lo que no existe, lo construimos
              </h2>
              <p>
                NexusOne está pensado para crecer con quien lo usa. Si tu empresa trabaja con algo que el sistema no tiene —órdenes
                de trabajo, rutas de reparto, comisiones— se desarrolla como un módulo nuevo.
              </p>
            </div>
            <ol className="space-y-3">
              {STEPS.map((step, index) => (
                <li key={step} className="flex items-center gap-4 rounded-xl bg-[#1a1a1a] p-4 text-white">
                  <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FFC83D] text-sm font-semibold text-[#1a1a1a]">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="preguntas" aria-labelledby="faq-titulo" className="border-t">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 md:px-6 lg:grid-cols-[1fr_1.6fr]">
            <h2 id="faq-titulo" className="max-w-sm text-3xl font-semibold tracking-tight sm:text-4xl">
              Preguntas frecuentes
            </h2>
            <Faq />
          </div>
        </section>

        <section aria-labelledby="cierre-titulo" className="border-t bg-foreground text-background">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 md:px-6">
            <h2 id="cierre-titulo" className="max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl">
              Empieza con lo que ya existe y pide lo que te falta
            </h2>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" variant="secondary">
                <PrimaryLink signedIn={signedIn} />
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
        <nav aria-label="Secciones" className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {SECTION_LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
          <GuestOnly signedIn={signedIn}>
            <AppLink href="/auth/login">Iniciar sesión</AppLink>
          </GuestOnly>
        </nav>
      </footer>
    </div>
  )
}
