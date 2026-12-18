'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { cn } from '@/lib/utils'
import { createResourceAction, setResourceActiveAction, updateResourceAction } from '../action/agenda-action'
import { MAX_RESOURCE_NAME, RESOURCE_COLORS, type ResourceColor } from '../constants'
import type { Resource } from '../types/agenda'
import { RESOURCE_COLOR_LABEL, RESOURCE_DOT } from '../utils/resourceColors'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  organizationId: string
  resources: Resource[]
  onChanged: () => void
}

/** Elige el color de un profesional entre la paleta. Cada opción lleva su nombre, no solo el color. */
function ColorPicker({ name, value, onChange }: { name: string; value: ResourceColor; onChange: (color: ResourceColor) => void }) {
  return (
    <fieldset>
      <legend className="sr-only">Color</legend>
      <div className="flex flex-wrap gap-1.5">
        {RESOURCE_COLORS.map((color) => (
          <label key={color} className="relative">
            <input type="radio" name={name} value={color} checked={value === color} onChange={() => onChange(color)} className="peer sr-only" aria-label={RESOURCE_COLOR_LABEL[color]} />
            <span title={RESOURCE_COLOR_LABEL[color]} className={cn('block size-6 cursor-pointer rounded-full ring-offset-2 ring-offset-background peer-checked:ring-2 peer-checked:ring-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring', RESOURCE_DOT[color])} />
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function ResourceRow({ resource, organizationId, onChanged }: { resource: Resource; organizationId: string; onChanged: () => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(resource.name)
  const [color, setColor] = useState<ResourceColor>(resource.color)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async () => {
    setBusy(true)
    setError('')
    const result = await updateResourceAction({ organizationId, resourceId: resource.id, name, color })
    setBusy(false)
    if (result.error) return setError(result.error)
    toast.success(result.success)
    setEditing(false)
    onChanged()
  }

  const toggleActive = async () => {
    setBusy(true)
    const result = await setResourceActiveAction({ organizationId, resourceId: resource.id, active: !resource.active })
    setBusy(false)
    if (result.error) return toast.error(result.error)
    toast.success(result.success)
    onChanged()
  }

  if (editing) {
    return (
      <li className="space-y-2 rounded-lg border p-3">
        <Label htmlFor={`resource-name-${resource.id}`}>Nombre</Label>
        <Input id={`resource-name-${resource.id}`} value={name} maxLength={MAX_RESOURCE_NAME} onChange={(e) => setName(e.target.value)} />
        <ColorPicker name={`color-${resource.id}`} value={color} onChange={setColor} />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => void save()}>
            Guardar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setName(resource.name); setColor(resource.color); setError('') }}>
            Cancelar
          </Button>
        </div>
      </li>
    )
  }

  return (
    <li className="flex items-center gap-3 rounded-lg border p-3">
      <span aria-hidden className={cn('size-3 shrink-0 rounded-full', RESOURCE_DOT[resource.color])} />
      <span className={cn('min-w-0 flex-1 truncate', !resource.active && 'text-muted-foreground')}>{resource.name}</span>
      {!resource.active && <Badge variant="outline">Archivado</Badge>}
      {resource.active && (
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)} aria-label={`Editar a ${resource.name}`}>
          Editar
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void toggleActive()} aria-label={`${resource.active ? 'Archivar' : 'Reactivar'} a ${resource.name}`}>
        {resource.active ? 'Archivar' : 'Reactivar'}
      </Button>
    </li>
  )
}

export function ResourcesDialog({ open, onOpenChange, organizationId, resources, onChanged }: Props) {
  const [name, setName] = useState('')
  const [color, setColor] = useState<ResourceColor>('teal')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const add = async () => {
    setBusy(true)
    setError('')
    const result = await createResourceAction({ organizationId, name, color })
    setBusy(false)
    if (result.error) return setError(result.error)
    toast.success(result.success)
    setName('')
    onChanged()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Profesionales</DialogTitle>
          <DialogDescription>
            Si en tu empresa atienden varias personas (o varios puestos), agrégalas aquí y cada cita se asigna a una. Si no, no necesitas crear ninguna.
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          className="space-y-2 rounded-lg border bg-muted/30 p-3"
          onSubmit={(event) => {
            event.preventDefault()
            void add()
          }}
        >
          <Label htmlFor="new-resource-name">Nuevo profesional</Label>
          <Input id="new-resource-name" value={name} maxLength={MAX_RESOURCE_NAME} onChange={(e) => setName(e.target.value)} placeholder="Nombre" />
          <ColorPicker name="new-resource-color" value={color} onChange={setColor} />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="sm" disabled={busy || !name.trim()}>
            Agregar
          </Button>
        </form>

        {resources.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay profesionales: todas las citas van en una sola agenda.</p>
        ) : (
          <ul aria-label="Profesionales" className="space-y-2">
            {resources.map((resource) => (
              <ResourceRow key={resource.id} resource={resource} organizationId={organizationId} onChanged={onChanged} />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
