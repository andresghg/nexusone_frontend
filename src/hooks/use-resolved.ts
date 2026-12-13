'use client'

import { useEffect, useState } from 'react'

const isThenable = <T,>(value: PromiseLike<T> | T): value is PromiseLike<T> =>
  typeof (value as PromiseLike<T> | null)?.then === 'function'

/**
 * Lee un dato que el servidor manda "en camino" (una promesa pasada como prop) SIN bloquear el primer pintado:
 * mientras llega devuelve `initial`, y cuando llega, el valor. Si el servidor manda una promesa nueva (p. ej. tras
 * un `revalidatePath`) se conserva el último valor recibido hasta que llegue el nuevo: no parpadea a `initial`.
 * Si `source` no es una promesa, lo devuelve tal cual. Un error de la promesa se ignora (queda el último valor).
 */
export function useResolved<T>(source: PromiseLike<T> | T, initial: T): T {
  const [settled, setSettled] = useState<{ value: T } | null>(null)

  useEffect(() => {
    if (!isThenable(source)) return
    let active = true
    source.then(
      (value) => {
        if (active) setSettled({ value })
      },
      () => {},
    )
    return () => {
      active = false
    }
  }, [source])

  if (!isThenable(source)) return source
  return settled ? settled.value : initial
}
