'use client'

import { AppLink } from '@/lib/router-adapter'
import { useHasSession } from '../hooks/useHasSession'

/** `signedIn` explícito manda (pruebas, o si alguna vez la página vuelve a ser dinámica); si no, se detecta en el navegador. */
export function useSignedIn(signedIn?: boolean) {
  const detected = useHasSession()
  return signedIn ?? detected
}

export const PRIMARY_GUEST = { href: '/auth/registrar', label: 'Crear mi cuenta' } as const
export const PRIMARY_SIGNED_IN = { href: '/dashboard', label: 'Ir a mi panel' } as const

/** Se usa dentro de `<Button asChild>`: reenvía el resto de props (clase, ref…) que le pasa el botón. */
export function PrimaryLink({ signedIn, ...props }: { signedIn?: boolean } & Omit<React.ComponentProps<typeof AppLink>, 'href' | 'children'>) {
  const primary = useSignedIn(signedIn) ? PRIMARY_SIGNED_IN : PRIMARY_GUEST
  return (
    <AppLink {...props} href={primary.href}>
      {primary.label}
    </AppLink>
  )
}

/** Muestra a sus hijos solo cuando NO hay sesión (p. ej. "Iniciar sesión"). */
export function GuestOnly({ signedIn, children }: { signedIn?: boolean; children: React.ReactNode }) {
  return useSignedIn(signedIn) ? null : <>{children}</>
}
