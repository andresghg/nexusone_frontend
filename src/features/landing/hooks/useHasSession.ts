'use client'

import { useSyncExternalStore } from 'react'

// Cookie de sesión de Supabase: sb-<proyecto>-auth-token (puede venir fragmentada: .0, .1)
const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;]+-auth-token/

const subscribe = () => () => {}
const getSnapshot = () => SESSION_COOKIE.test(document.cookie)
const getServerSnapshot = () => false

/**
 * ¿Hay una sesión iniciada? Solo mira si existe la cookie: sirve para cambiar un botón de la landing
 * ("Crear mi cuenta" → "Ir a mi panel") sin que la página tenga que consultar la sesión en el servidor y,
 * por eso, pueda ser estática. No valida nada: /dashboard revisa la sesión de verdad.
 */
export function useHasSession(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
