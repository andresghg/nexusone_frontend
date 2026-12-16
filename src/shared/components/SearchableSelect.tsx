'use client'

import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/shared/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/shared/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover'

export type SearchableOption = {
  value: string
  label: string
  /** Texto corto a la derecha (p. ej. el desfase horario). */
  detail?: string
  /** Palabras extra por las que también se encuentra la opción. */
  keywords?: string[]
  /** Encabezado bajo el que se agrupa. Las opciones sin grupo van primero, sin encabezado. */
  group?: string
}

/** Minúsculas y sin tildes: "dolar" encuentra "Dólar". */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

type Props = {
  id?: string
  value: string
  onChange: (value: string) => void
  /** Lista de opciones, o una función que la arma: solo se llama cuando se abre el desplegable (útil si es cara). */
  options: SearchableOption[] | (() => SearchableOption[])
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  disabled?: boolean
  onBlur?: () => void
} & Pick<ComponentProps<'button'>, 'aria-invalid' | 'aria-describedby'>

/**
 * Desplegable con buscador para listas largas (monedas, zonas horarias…): muestra TODAS las opciones, agrupadas,
 * y se filtra al escribir (sin distinguir tildes ni mayúsculas). Si el valor actual no está en la lista
 * (por ejemplo un dato guardado antes), se conserva y se muestra igual.
 */
export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Selecciona…',
  searchPlaceholder = 'Buscar…',
  emptyText = 'Sin resultados.',
  disabled,
  onBlur,
  ...aria
}: Props) {
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  // Si las opciones son una función, se arman la primera vez que se abre el desplegable
  const [lazyOptions, setLazyOptions] = useState<SearchableOption[] | null>(null)
  const resolved = typeof options === 'function' ? lazyOptions : options

  const items = useMemo(() => {
    const list = resolved ?? []
    return value && !list.some((option) => option.value === value) ? [{ value, label: value }, ...list] : list
  }, [resolved, value])

  const groups = useMemo(() => {
    const byGroup = new Map<string, SearchableOption[]>()
    for (const option of items) {
      const key = option.group ?? ''
      byGroup.set(key, [...(byGroup.get(key) ?? []), option])
    }
    return [...byGroup.entries()]
  }, [items])

  const selected = items.find((option) => option.value === value)

  // Al abrir, deja a la vista la opción elegida (la lista es larga)
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      listRef.current?.querySelector('[data-checked="true"]')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [open])

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && typeof options === 'function' && lazyOptions === null) setLazyOptions(options())
        setOpen(next)
        if (!next) onBlur?.()
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          disabled={disabled}
          className="w-full justify-between font-normal"
          {...aria}
        >
          <span className={cn('truncate', !value && 'text-muted-foreground')} suppressHydrationWarning>
            {selected?.label ?? (value || placeholder)}
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command label={searchPlaceholder} defaultValue={value}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList ref={listRef}>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {groups.map(([group, groupItems]) => (
              <CommandGroup key={group || 'sin-grupo'} heading={group || undefined}>
                {groupItems.map((option) => {
                  const checked = option.value === value
                  return (
                    <CommandItem
                      key={option.value}
                      value={option.value}
                      keywords={[option.label, fold(option.label), ...(option.keywords ?? [])]}
                      data-checked={checked}
                      onSelect={() => {
                        onChange(option.value)
                        setOpen(false)
                        onBlur?.()
                      }}
                    >
                      <span className="truncate">{option.label}</span>
                      {option.detail && (
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{option.detail}</span>
                      )}
                      <Check aria-hidden className={cn('size-4', !option.detail && 'ml-auto', checked ? 'opacity-100' : 'opacity-0')} />
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
