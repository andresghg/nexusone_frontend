import 'server-only'

/**
 * Mide cuánto tarda una operación del servidor. Solo escribe en consola si PERF_LOG=1,
 * así que se puede dejar puesto en producción sin ruido.
 *
 *   const rows = await timed('inventario.list', () => productService.list(...))
 */
export async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  if (process.env.PERF_LOG !== '1') return fn()
  const start = performance.now()
  try {
    return await fn()
  } finally {
    console.log(`[perf] ${label} ${(performance.now() - start).toFixed(1)}ms`)
  }
}
