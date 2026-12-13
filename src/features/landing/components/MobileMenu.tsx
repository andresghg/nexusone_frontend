'use client'

import { Menu } from 'lucide-react'
import { useState } from 'react'
import { AppLink } from '@/lib/router-adapter'
import { Button } from '@/shared/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/shared/components/ui/sheet'
import { SECTION_LINKS } from '../data/landingContent'
import { PRIMARY_GUEST, PRIMARY_SIGNED_IN, useSignedIn } from './SessionAware'

type Props = { signedIn?: boolean }

/** El menú del celular (el mismo gesto que el del panel): secciones de la página y acceso a la cuenta. Desde md no se muestra. */
export function MobileMenu({ signedIn: signedInProp }: Props) {
  const [open, setOpen] = useState(false)
  const signedIn = useSignedIn(signedInProp)
  const primary = signedIn ? PRIMARY_SIGNED_IN : PRIMARY_GUEST

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Abrir menú" className="size-11 md:hidden">
          <Menu className="size-5" aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[85vw] max-w-xs">
        <SheetHeader>
          <SheetTitle>Menú</SheetTitle>
          <SheetDescription className="sr-only">Secciones de la página y acceso a tu cuenta.</SheetDescription>
        </SheetHeader>
        <nav aria-label="Menú" className="flex flex-col gap-1 px-4">
          {SECTION_LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-md px-3 text-base hover:bg-muted">
              {link.label}
            </a>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 border-t p-4">
          {!signedIn && (
            <Button asChild variant="outline" size="lg">
              <AppLink href="/auth/login">Iniciar sesión</AppLink>
            </Button>
          )}
          <Button asChild size="lg">
            <AppLink href={primary.href}>{primary.label}</AppLink>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
