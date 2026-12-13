// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useResolved } from './use-resolved'

afterEach(cleanup)

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useResolved', () => {
  it('un valor que no es promesa se devuelve tal cual', () => {
    expect(renderHook(() => useResolved(5, 0)).result.current).toBe(5)
  })

  it('mientras la promesa no llega devuelve el valor inicial y luego el resuelto', async () => {
    const d = deferred<number>()
    const { result } = renderHook(() => useResolved(d.promise, 0))
    expect(result.current).toBe(0)
    await act(async () => d.resolve(7))
    expect(result.current).toBe(7)
  })

  it('con una promesa nueva conserva el último valor hasta que llegue el siguiente (sin parpadeo)', async () => {
    const first = deferred<number>()
    const second = deferred<number>()
    const { result, rerender } = renderHook(({ p }) => useResolved(p, 0), { initialProps: { p: first.promise } })
    await act(async () => first.resolve(3))
    expect(result.current).toBe(3)

    rerender({ p: second.promise })
    expect(result.current).toBe(3)
    await act(async () => second.resolve(9))
    expect(result.current).toBe(9)
  })

  it('si la promesa falla, queda el valor inicial y no revienta', async () => {
    const d = deferred<number>()
    const { result } = renderHook(() => useResolved(d.promise, 1))
    await act(async () => d.reject(new Error('x')))
    expect(result.current).toBe(1)
  })

  it('una promesa vieja que llega tarde no pisa a la nueva', async () => {
    const old = deferred<number>()
    const fresh = deferred<number>()
    const { result, rerender } = renderHook(({ p }) => useResolved(p, 0), { initialProps: { p: old.promise } })
    rerender({ p: fresh.promise })
    await act(async () => fresh.resolve(2))
    await act(async () => old.resolve(1))
    expect(result.current).toBe(2)
  })
})
