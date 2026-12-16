// Agenda de punta a punta (servicio + repositorio real) contra Postgres (PGlite). Se salta si PGlite no está instalado.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

type Pg = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>
  exec: (text: string) => Promise<unknown>
}

const holder = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/db', () => ({
  get db() {
    return holder.db
  },
}))

const pgliteName = '@electric-sql/pglite'
const pgliteModule = (await import(/* @vite-ignore */ pgliteName).catch(() => null)) as { PGlite: new () => Pg } | null
const hasPglite = pgliteModule !== null

import { DEFAULT_BILLING_SETTINGS, type BillingSettings } from '@/features/billing/types/billing'
import type { AppointmentView } from '../types/agenda'
import { agendaRepository } from './AgendaRepository'
import { AgendaService } from './AgendaService'

const sqlFile = hasPglite
  ? readdirSync(resolve(process.cwd(), 'db/sql')).filter((n) => n.endsWith('.sql')).sort().map((name) => readFileSync(resolve(process.cwd(), 'db/sql', name), 'utf8')).join('\n')
  : ''
let client: Pg
let userId = ''
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await client.query<T>(text, params)).rows

let clock = new Date('2026-11-28T15:00:00Z') // 12:00 en Santiago
const settings: BillingSettings = { ...DEFAULT_BILLING_SETTINGS, timezone: 'America/Santiago' }
const ALL = ['gestion.agenda.read', 'gestion.agenda.write']
const access = (permissions: string[]) => ({
  authorize: async (_u: string, org: string, permission: string) => (permissions.includes(permission) ? ({ organizationId: org, role: 'admin', permissions } as never) : null),
})
const serviceFor = (permissions = ALL, tz = 'America/Santiago') =>
  new AgendaService(agendaRepository, { find: async () => ({ ...settings, timezone: tz }), save: async () => {} } as never, access(permissions), () => clock)
const agenda = serviceFor()

const newOrg = async () => (await q<{ id: string }>(`insert into organizations(name, slug) values ('Org', $1) returning id`, [`s-${Math.random().toString(36).slice(2)}`]))[0].id
const newCustomer = async (org: string, name = 'María Pérez') => (await q<{ id: string }>(`insert into customers(organization_id, name) values ($1,$2) returning id`, [org, name]))[0].id

type Over = Partial<{ title: string; date: string; time: string; durationMinutes: number; customerId: string | null; contactName: string; contactPhone: string; resourceId: string | null; notes: string; allowOverlap: boolean }>
const input = (org: string, over: Over = {}) => ({ organizationId: org, title: 'Control', date: '2026-11-28', time: '10:00', durationMinutes: 30, ...over })
const create = async (org: string, over: Over = {}) => {
  const result = await agenda.create(userId, input(org, over))
  if (!('appointment' in result)) throw new Error('no se creó: ' + JSON.stringify(result))
  return result.appointment
}
const list = async (org: string, from: string, to = from, resourceId?: string) => {
  const result = await agenda.list(userId, { organizationId: org, from, to, resourceId })
  if (!('appointments' in result)) throw new Error(result.error)
  return result
}
const newResource = async (org: string, name: string, color = 'teal') => {
  const result = await agenda.createResource(userId, { organizationId: org, name, color })
  if (!('resource' in result)) throw new Error(result.error)
  return result.resource
}
const stored = async (id: string) => (await q<{ starts_at: string; ends_at: string; status: string }>(`select to_char(starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI') starts_at, to_char(ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI') ends_at, status from appointments where id=$1`, [id]))[0]
const brief = (a: AppointmentView) => `${a.startTime}-${a.endTime} ${a.title}`

afterEach(() => vi.restoreAllMocks())

describe.skipIf(!hasPglite)('Agenda contra Postgres real', () => {
  beforeAll(async () => {
    const { PGlite } = pgliteModule!
    const { drizzle } = await import('drizzle-orm/pglite')
    client = new PGlite()
    await client.exec(`
      create schema auth; create table auth.users (id uuid primary key default gen_random_uuid());
      create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text);
      create table public.organizations (id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, owner_user_id uuid,
        legal_name text, tax_id text, business_activity text, address text, commune text, region text, phone text, contact_email text,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now());
      create table public.organization_modules (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        module_key text not null, enabled boolean not null default true, settings jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now());
      create table public.products (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        category_id uuid, sku text not null, barcode text, name text not null, description text, unit text not null default 'un',
        price numeric(14,2) not null default 0, cost numeric(14,2) not null default 0, min_stock numeric(14,3) not null default 0,
        track_stock boolean not null default true, active boolean not null default true,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
        unique (organization_id, id), unique (organization_id, sku));
      create table public.stock_movements (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
        product_id uuid not null, type text not null check (type in ('in','out','adjustment')), delta numeric(14,3) not null, reason text, created_by uuid,
        created_at timestamptz not null default now(),
        foreign key (organization_id, product_id) references public.products(organization_id, id),
        check (((type = 'in' and delta > 0) or (type = 'out' and delta < 0) or (type = 'adjustment' and delta <> 0))));`)
    await client.exec(sqlFile)
    userId = (await q<{ id: string }>(`insert into auth.users default values returning id`))[0].id
    await q(`insert into public.profiles(id, full_name) values ($1, 'Dra. Paz')`, [userId])
    holder.db = drizzle({ client: client as never })
  })

  describe('crear y mostrar', () => {
    it('guarda el instante real de la hora de la empresa y lo muestra en su zona', async () => {
      const org = await newOrg()
      const a = await create(org, { title: 'Control anual', date: '2026-11-28', time: '10:00', durationMinutes: 45, notes: 'Trae exámenes', contactName: 'Ana' })
      expect(await stored(a.id)).toEqual({ starts_at: '2026-11-28T13:00', ends_at: '2026-11-28T13:45', status: 'scheduled' }) // Santiago en verano: UTC−3
      expect(a).toMatchObject({ title: 'Control anual', date: '2026-11-28', startTime: '10:00', endTime: '10:45', durationMinutes: 45, status: 'scheduled', notes: 'Trae exámenes', contactName: 'Ana', customerId: null, resourceId: null })
    })

    it('registra quién la creó', async () => {
      const org = await newOrg()
      const a = await create(org)
      expect((await q<{ created_by: string }>(`select created_by from appointments where id=$1`, [a.id]))[0].created_by).toBe(userId)
    })

    it('la misma hora de pared en empresas de zonas distintas son instantes distintos', async () => {
      const chile = await newOrg()
      const spain = await newOrg()
      const a = await create(chile)
      const result = await serviceFor(ALL, 'Europe/Madrid').create(userId, input(spain))
      if (!('appointment' in result)) throw new Error('x')
      expect((await stored(a.id)).starts_at).toBe('2026-11-28T13:00')
      expect((await stored(result.appointment.id)).starts_at).toBe('2026-11-28T09:00') // Madrid en noviembre: UTC+1
      expect(result.appointment.startTime).toBe('10:00')
    })

    it('una hora que no existe por el cambio de hora se corre hacia adelante', async () => {
      const org = await newOrg()
      const a = await create(org, { date: '2026-09-06', time: '00:30' })
      expect(a).toMatchObject({ date: '2026-09-06', startTime: '01:30' })
    })

    it('con un cliente registrado muestra su nombre y descarta el nombre libre', async () => {
      const org = await newOrg()
      const customerId = await newCustomer(org, 'María Pérez')
      const a = await create(org, { customerId, contactName: 'Otro nombre' })
      expect(a).toMatchObject({ customerId, customerName: 'María Pérez', contactName: '' })
      expect((await q<{ contact_name: string | null }>(`select contact_name from appointments where id=$1`, [a.id]))[0].contact_name).toBeNull()
    })

    it('un cliente de otra empresa se rechaza, y no se crea nada', async () => {
      const mine = await newOrg()
      const theirs = await newOrg()
      const foreign = await newCustomer(theirs)
      expect(await agenda.create(userId, input(mine, { customerId: foreign }))).toEqual({ error: 'El cliente no existe' })
      expect(await q(`select 1 from appointments where organization_id=$1`, [mine])).toEqual([])
    })

    it('rechaza lo inválido con el mensaje de la validación', async () => {
      const org = await newOrg()
      expect(await agenda.create(userId, input(org, { time: '25:00' }))).toEqual({ error: 'Hora inválida' })
      expect(await agenda.create(userId, input(org, { durationMinutes: 3 }))).toEqual({ error: 'La duración mínima es de 5 minutos' })
    })
  })

  describe('listar', () => {
    it('trae las citas del día en orden de hora, con la zona y el idioma de la empresa', async () => {
      const org = await newOrg()
      await create(org, { title: 'Tarde', time: '16:00' })
      await create(org, { title: 'Mañana', time: '09:00' })
      await create(org, { title: 'Otro día', date: '2026-11-29', time: '09:00' })
      // Sin índice, Postgres devuelve las filas en el orden en que se insertaron: así el ORDER BY se prueba de verdad
      await client.exec(`set enable_indexscan = off; set enable_bitmapscan = off; set enable_indexonlyscan = off`)
      let result
      try {
        result = await list(org, '2026-11-28')
      } finally {
        await client.exec(`reset enable_indexscan; reset enable_bitmapscan; reset enable_indexonlyscan`)
      }
      expect(result.appointments.map(brief)).toEqual(['09:00-09:30 Mañana', '16:00-16:30 Tarde'])
      expect(result).toMatchObject({ timezone: 'America/Santiago', locale: DEFAULT_BILLING_SETTINGS.locale })
    })

    it('el día se corta a medianoche DE LA EMPRESA, no de UTC', async () => {
      const org = await newOrg()
      await create(org, { title: 'Casi medianoche', time: '23:30' }) // 02:30Z del 29
      await create(org, { title: 'Pasada la medianoche', date: '2026-11-29', time: '00:00' }) // 03:00Z del 29
      expect((await list(org, '2026-11-28')).appointments.map((a) => a.title)).toEqual(['Casi medianoche'])
      expect((await list(org, '2026-11-29')).appointments.map((a) => a.title)).toEqual(['Pasada la medianoche'])
    })

    it('una cita que cruza la medianoche aparece en los dos días y se ubica en el de inicio', async () => {
      const org = await newOrg()
      const a = await create(org, { title: 'Guardia', time: '23:30', durationMinutes: 60 })
      expect(a).toMatchObject({ date: '2026-11-28', startTime: '23:30', endTime: '00:30' })
      expect((await list(org, '2026-11-28')).appointments).toHaveLength(1)
      expect((await list(org, '2026-11-29')).appointments).toHaveLength(1)
      expect((await list(org, '2026-11-27')).appointments).toHaveLength(0)
    })

    it('lista una semana y respeta el tope de 42 días', async () => {
      const org = await newOrg()
      await create(org, { date: '2026-11-23' })
      await create(org, { date: '2026-11-29' })
      await create(org, { date: '2026-11-30' })
      expect((await list(org, '2026-11-23', '2026-11-29')).appointments).toHaveLength(2)
      expect(await agenda.list(userId, { organizationId: org, from: '2026-01-01', to: '2026-02-12' })).toEqual({ error: 'El rango no puede pasar de 42 días' })
      expect(await agenda.list(userId, { organizationId: org, from: '2026-11-29', to: '2026-11-23' })).toEqual({ error: 'La fecha final no puede ser anterior a la inicial' })
    })

    it('filtra por profesional, o por "sin profesional"', async () => {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana')
      const luis = await newResource(org, 'Luis', 'blue')
      await create(org, { title: 'De Ana', resourceId: ana.id })
      await create(org, { title: 'De Luis', resourceId: luis.id, time: '11:00' })
      await create(org, { title: 'Sin nadie', time: '12:00' })
      expect((await list(org, '2026-11-28', '2026-11-28', ana.id)).appointments.map((a) => a.title)).toEqual(['De Ana'])
      expect((await list(org, '2026-11-28', '2026-11-28', 'none')).appointments.map((a) => a.title)).toEqual(['Sin nadie'])
      expect((await list(org, '2026-11-28')).appointments).toHaveLength(3)
    })

    it('cada cita trae el nombre y el color de su profesional', async () => {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana', 'violet')
      const a = await create(org, { resourceId: ana.id })
      expect(a).toMatchObject({ resourceId: ana.id, resourceName: 'Ana', resourceColor: 'violet' })
    })

    it('cada empresa ve solo sus citas', async () => {
      const a = await newOrg()
      const b = await newOrg()
      await create(a, { title: 'De A' })
      await create(b, { title: 'De B' })
      expect((await list(a, '2026-11-28')).appointments.map((x) => x.title)).toEqual(['De A'])
      expect((await list(b, '2026-11-28')).appointments.map((x) => x.title)).toEqual(['De B'])
    })
  })

  describe('cruces de horario', () => {
    it('una cita que se cruza no se guarda y se informa con cuál', async () => {
      const org = await newOrg()
      await create(org, { title: 'Primera', time: '10:00', durationMinutes: 60 })
      const result = await agenda.create(userId, input(org, { title: 'Segunda', time: '10:30' }))
      expect(result).toEqual({ conflicts: [{ id: expect.any(String), title: 'Primera', startTime: '10:00', endTime: '11:00', resourceName: null }] })
      expect((await list(org, '2026-11-28')).appointments).toHaveLength(1)
    })

    it('con "guardar igual" se guarda y ambas quedan marcadas como cruzadas al listar', async () => {
      const org = await newOrg()
      const first = await create(org, { time: '10:00', durationMinutes: 60 })
      const second = await create(org, { title: 'Sobrecupo', time: '10:30', allowOverlap: true })
      const result = await list(org, '2026-11-28')
      expect(result.appointments).toHaveLength(2)
      expect(result.conflictIds.sort()).toEqual([first.id, second.id].sort())
    })

    it('un horario contiguo no es cruce', async () => {
      const org = await newOrg()
      await create(org, { time: '10:00', durationMinutes: 60 })
      await create(org, { title: 'Justo después', time: '11:00' })
      await create(org, { title: 'Justo antes', time: '09:30' })
      expect((await list(org, '2026-11-28')).conflictIds).toEqual([])
    })

    it('una cita cancelada libera el horario', async () => {
      const org = await newOrg()
      const first = await create(org, { time: '10:00', durationMinutes: 60 })
      await agenda.setStatus(userId, { organizationId: org, appointmentId: first.id, status: 'canceled' })
      expect(await agenda.create(userId, input(org, { time: '10:15' }))).toHaveProperty('appointment')
    })

    it('dos profesionales distintos pueden tener la misma hora, pero uno consigo mismo no', async () => {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana')
      const luis = await newResource(org, 'Luis', 'blue')
      await create(org, { resourceId: ana.id })
      expect(await agenda.create(userId, input(org, { resourceId: luis.id }))).toHaveProperty('appointment')
      expect(await agenda.create(userId, input(org, { resourceId: ana.id }))).toHaveProperty('conflicts')
      expect(await agenda.create(userId, input(org, {}))).toHaveProperty('appointment') // sin profesional: otra agenda
    })

    it('el cruce de otra empresa no cuenta', async () => {
      const a = await newOrg()
      const b = await newOrg()
      await create(a)
      expect(await agenda.create(userId, input(b))).toHaveProperty('appointment')
    })
  })

  describe('editar y reprogramar', () => {
    it('cambia título, hora y notas', async () => {
      const org = await newOrg()
      const a = await create(org)
      const result = await agenda.update(userId, { ...input(org, { title: 'Nuevo', time: '15:00', durationMinutes: 60, notes: 'x' }), appointmentId: a.id })
      expect(result).toMatchObject({ appointment: { id: a.id, title: 'Nuevo', startTime: '15:00', endTime: '16:00', notes: 'x' } })
      expect((await stored(a.id)).starts_at).toBe('2026-11-28T18:00')
    })

    it('mover una cita no la cruza consigo misma', async () => {
      const org = await newOrg()
      const a = await create(org, { time: '10:00', durationMinutes: 60 })
      expect(await agenda.update(userId, { ...input(org, { time: '10:15', durationMinutes: 60 }), appointmentId: a.id })).toHaveProperty('appointment')
    })

    it('mover una cita sobre otra avisa del cruce y no cambia nada', async () => {
      const org = await newOrg()
      await create(org, { title: 'Fija', time: '14:00' })
      const a = await create(org, { time: '10:00' })
      const result = await agenda.update(userId, { ...input(org, { time: '14:15' }), appointmentId: a.id })
      expect(result).toMatchObject({ conflicts: [{ title: 'Fija' }] })
      expect((await stored(a.id)).starts_at).toBe('2026-11-28T13:00')
    })

    it('se puede cambiar de profesional o dejarla sin profesional', async () => {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana')
      const a = await create(org, { resourceId: ana.id })
      const result = await agenda.update(userId, { ...input(org), appointmentId: a.id, resourceId: null })
      expect(result).toMatchObject({ appointment: { resourceId: null, resourceName: null } })
    })

    it('al vincular un cliente se borra el nombre libre, y al desvincularlo vuelve a usarse', async () => {
      const org = await newOrg()
      const customerId = await newCustomer(org)
      const a = await create(org, { contactName: 'Ana' })
      const withCustomer = await agenda.update(userId, { ...input(org, { contactName: 'Ana', customerId }), appointmentId: a.id })
      expect(withCustomer).toMatchObject({ appointment: { customerId, contactName: '' } })
      const without = await agenda.update(userId, { ...input(org, { contactName: 'Luisa' }), appointmentId: a.id })
      expect(without).toMatchObject({ appointment: { customerId: null, customerName: null, contactName: 'Luisa' } })
    })

    it('una cita cerrada no se edita: primero se reabre', async () => {
      const org = await newOrg()
      const a = await create(org, { date: '2026-11-27' })
      await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'completed' })
      expect(await agenda.update(userId, { ...input(org), appointmentId: a.id })).toEqual({ error: 'Reabre la cita para poder editarla' })
      await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'scheduled' })
      expect(await agenda.update(userId, { ...input(org, { title: 'Corregida' }), appointmentId: a.id })).toHaveProperty('appointment')
    })

    it('una cita que no existe, o es de otra empresa, no se edita', async () => {
      const mine = await newOrg()
      const theirs = await newOrg()
      const foreign = await create(theirs, { title: 'Ajena' })
      expect(await agenda.update(userId, { ...input(mine), appointmentId: foreign.id })).toEqual({ error: 'La cita no existe' })
      expect(await agenda.update(userId, { ...input(mine), appointmentId: '00000000-0000-4000-8000-000000000000' })).toEqual({ error: 'La cita no existe' })
      expect((await list(theirs, '2026-11-28')).appointments[0].title).toBe('Ajena')
    })
  })

  describe('estados y borrado', () => {
    it('atender una cita que ya empezó, y reabrirla', async () => {
      const org = await newOrg()
      const a = await create(org, { date: '2026-11-28', time: '09:00' }) // reloj: 12:00
      expect(await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'completed' })).toMatchObject({ appointment: { status: 'completed' } })
      expect(await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'scheduled' })).toMatchObject({ appointment: { status: 'scheduled' } })
    })

    it('no se puede atender una cita futura, pero sí cancelarla', async () => {
      const org = await newOrg()
      const a = await create(org, { date: '2026-11-30' })
      expect(await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'completed' })).toEqual({ error: 'La cita aún no empieza' })
      expect(await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'canceled' })).toMatchObject({ appointment: { status: 'canceled' } })
      expect((await stored(a.id)).status).toBe('canceled')
    })

    it('"no asistió" y el salto entre estados cerrados', async () => {
      const org = await newOrg()
      const a = await create(org, { date: '2026-11-27' })
      await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'no_show' })
      expect(await agenda.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'completed' })).toEqual({ error: 'Reabre la cita antes de cambiarle el estado' })
    })

    it('el estado de una cita de otra empresa no se toca', async () => {
      const mine = await newOrg()
      const foreign = await create(await newOrg(), { date: '2026-11-27' })
      expect(await agenda.setStatus(userId, { organizationId: mine, appointmentId: foreign.id, status: 'canceled' })).toEqual({ error: 'La cita no existe' })
      expect((await stored(foreign.id)).status).toBe('scheduled')
    })

    it('borrar quita la cita, solo de la propia empresa', async () => {
      const mine = await newOrg()
      const theirs = await newOrg()
      const a = await create(mine)
      const b = await create(theirs)
      expect(await agenda.remove(userId, { organizationId: theirs, appointmentId: a.id })).toEqual({ error: 'La cita no existe' })
      expect(await agenda.remove(userId, { organizationId: mine, appointmentId: a.id })).toEqual({ ok: true })
      expect(await q(`select 1 from appointments where id=$1`, [a.id])).toEqual([])
      expect(await q(`select 1 from appointments where id=$1`, [b.id])).toHaveLength(1)
      expect(await agenda.remove(userId, { organizationId: mine, appointmentId: a.id })).toEqual({ error: 'La cita no existe' })
    })
  })

  describe('profesionales', () => {
    it('se crean, se listan por nombre y no se repite un nombre activo (sin importar mayúsculas ni espacios)', async () => {
      const org = await newOrg()
      await newResource(org, 'Luis', 'blue')
      await newResource(org, 'Ana')
      // La validación previa debe frenarlo: si llegara a la base, el índice único también lo rechaza, pero dejando un error en el registro
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(await agenda.createResource(userId, { organizationId: org, name: ' ana ', color: 'red' })).toEqual({ error: 'Ya existe un profesional activo con ese nombre' })
      expect(logged).not.toHaveBeenCalled()
      const result = await agenda.listResources(userId, org)
      expect('resources' in result && result.resources.map((r) => r.name)).toEqual(['Ana', 'Luis'])
    })

    it('el mismo nombre en otra empresa sí se puede', async () => {
      await newResource(await newOrg(), 'Ana')
      await expect(newResource(await newOrg(), 'Ana')).resolves.toBeTruthy()
    })

    it('archivar lo saca de la lista, conserva sus citas y no se le pueden asignar nuevas', async () => {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana')
      const a = await create(org, { resourceId: ana.id })
      expect(await agenda.setResourceActive(userId, { organizationId: org, resourceId: ana.id, active: false })).toMatchObject({ resource: { active: false } })

      const active = await agenda.listResources(userId, org)
      const all = await agenda.listResources(userId, org, true)
      expect('resources' in active && active.resources).toEqual([])
      expect('resources' in all && all.resources.map((r) => r.name)).toEqual(['Ana'])
      expect((await list(org, '2026-11-28')).appointments[0]).toMatchObject({ id: a.id, resourceName: 'Ana' }) // el historial se conserva
      expect(await agenda.create(userId, input(org, { time: '15:00', resourceId: ana.id }))).toEqual({ error: 'El profesional está archivado' })
    })

    it('una cita que ya tenía al profesional archivado se puede seguir editando sin cambiarlo', async () => {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana')
      const a = await create(org, { resourceId: ana.id })
      await agenda.setResourceActive(userId, { organizationId: org, resourceId: ana.id, active: false })
      const result = await agenda.update(userId, { ...input(org, { title: 'Editada', resourceId: ana.id }), appointmentId: a.id })
      expect(result).toMatchObject({ appointment: { title: 'Editada', resourceName: 'Ana' } })
    })

    it('reactivar uno cuyo nombre ya usa otro activo se rechaza', async () => {
      const org = await newOrg()
      const old = await newResource(org, 'Ana')
      await agenda.setResourceActive(userId, { organizationId: org, resourceId: old.id, active: false })
      await newResource(org, 'Ana', 'red')
      expect(await agenda.setResourceActive(userId, { organizationId: org, resourceId: old.id, active: true })).toEqual({ error: 'No se puede reactivar: ya hay un profesional activo con ese nombre' })
    })

    it('un nombre archivado se puede volver a usar', async () => {
      const org = await newOrg()
      const old = await newResource(org, 'Ana')
      await agenda.setResourceActive(userId, { organizationId: org, resourceId: old.id, active: false })
      await expect(newResource(org, 'Ana', 'red')).resolves.toBeTruthy()
    })

    it('renombrar y cambiar el color; no se puede tomar el nombre de otro activo', async () => {
      const org = await newOrg()
      const ana = await newResource(org, 'Ana')
      await newResource(org, 'Luis', 'blue')
      expect(await agenda.updateResource(userId, { organizationId: org, resourceId: ana.id, name: 'Ana María', color: 'pink' })).toMatchObject({ resource: { name: 'Ana María', color: 'pink' } })
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(await agenda.updateResource(userId, { organizationId: org, resourceId: ana.id, name: 'luis', color: 'pink' })).toEqual({ error: 'Ya existe un profesional activo con ese nombre' })
      expect(logged).not.toHaveBeenCalled() // lo frena la validación previa, no el índice de la base
      expect(await agenda.updateResource(userId, { organizationId: org, resourceId: ana.id, name: 'Ana María', color: 'red' })).toHaveProperty('resource') // conservar su propio nombre
    })

    it('un profesional de otra empresa no se asigna, no se edita ni se archiva', async () => {
      const mine = await newOrg()
      const foreign = await newResource(await newOrg(), 'Ajeno')
      expect(await agenda.create(userId, input(mine, { resourceId: foreign.id }))).toEqual({ error: 'El profesional no existe' })
      expect(await agenda.updateResource(userId, { organizationId: mine, resourceId: foreign.id, name: 'X', color: 'red' })).toEqual({ error: 'El profesional no existe' })
      expect(await agenda.setResourceActive(userId, { organizationId: mine, resourceId: foreign.id, active: false })).toEqual({ error: 'El profesional no existe' })
    })
  })

  describe('horario de atención', () => {
    const week = (over: Record<number, Partial<{ closed: boolean; open: string; close: string }>> = {}) =>
      [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, closed: false, open: '09:00', close: '18:00', ...over[weekday] }))
    const getHours = async (org: string, svc = agenda) => {
      const result = await svc.getHours(userId, org)
      if (!('hours' in result)) throw new Error(result.error)
      return result.hours
    }

    it('una empresa que nunca lo configuró recibe los 7 días de 08:00 a 20:00', async () => {
      const hours = await getHours(await newOrg())
      expect(hours).toHaveLength(7)
      expect(hours.every((d) => !d.closed && d.open === '08:00' && d.close === '20:00')).toBe(true)
    })

    it('se guarda por día, con días cerrados, y se lee igual', async () => {
      const org = await newOrg()
      const saved = await agenda.saveHours(userId, { organizationId: org, days: week({ 6: { open: '10:00', close: '14:00' }, 7: { closed: true } }) })
      expect(saved).toMatchObject({ hours: expect.any(Array) })
      const hours = await getHours(org)
      expect(hours[0]).toEqual({ weekday: 1, closed: false, open: '09:00', close: '18:00' })
      expect(hours[5]).toEqual({ weekday: 6, closed: false, open: '10:00', close: '14:00' })
      expect(hours[6]).toMatchObject({ weekday: 7, closed: true })
      expect(await q(`select 1 from agenda_hours where organization_id=$1 and open_minute is null and close_minute is null`, [org])).toHaveLength(1)
    })

    it('guardar de nuevo reemplaza: siempre quedan exactamente 7 filas', async () => {
      const org = await newOrg()
      await agenda.saveHours(userId, { organizationId: org, days: week() })
      await agenda.saveHours(userId, { organizationId: org, days: week({ 1: { open: '08:30', close: '12:00' } }) })
      expect(await q(`select 1 from agenda_hours where organization_id=$1`, [org])).toHaveLength(7)
      expect((await getHours(org))[0]).toMatchObject({ open: '08:30', close: '12:00' })
    })

    it('un horario inválido no se guarda y conserva el anterior', async () => {
      const org = await newOrg()
      await agenda.saveHours(userId, { organizationId: org, days: week({ 3: { open: '07:00', close: '15:00' } }) })
      expect(await agenda.saveHours(userId, { organizationId: org, days: week({ 3: { open: '18:00', close: '09:00' } }) })).toEqual({ error: 'La hora de cierre debe ser posterior a la de apertura' })
      expect((await getHours(org))[2]).toMatchObject({ open: '07:00', close: '15:00' })
    })

    it('si la base falla a mitad de guardar, no se pierde el horario anterior (todo o nada)', async () => {
      const org = await newOrg()
      await agenda.saveHours(userId, { organizationId: org, days: week({ 2: { open: '07:00', close: '15:00' } }) })
      await expect(agendaRepository.replaceHours(org, [{ weekday: 1, openMinute: 540, closeMinute: 1080 }, { weekday: 2, openMinute: 600, closeMinute: 600 }])).rejects.toThrow()
      expect((await getHours(org))[1]).toMatchObject({ open: '07:00', close: '15:00' })
      expect(await q(`select 1 from agenda_hours where organization_id=$1`, [org])).toHaveLength(7)
    })

    it('cada empresa tiene el suyo', async () => {
      const [a, b] = [await newOrg(), await newOrg()]
      await agenda.saveHours(userId, { organizationId: a, days: week({ 1: { closed: true } }) })
      expect((await getHours(a))[0].closed).toBe(true)
      expect((await getHours(b))[0]).toMatchObject({ closed: false, open: '08:00' })
    })

    it('guardar un horario no toca las citas, ni impide agendar fuera de él', async () => {
      const org = await newOrg()
      await agenda.saveHours(userId, { organizationId: org, days: week({ 6: { closed: true } }) })
      const sabado = await create(org, { date: '2026-11-28', time: '07:00' }) // sábado, cerrado
      expect((await list(org, '2026-11-28')).appointments.map((a) => a.id)).toEqual([sabado.id])
    })

    it('leer exige permiso de lectura y guardar el de escritura', async () => {
      const org = await newOrg()
      const reader = serviceFor(['gestion.agenda.read'])
      expect(await getHours(org, reader)).toHaveLength(7)
      expect(await reader.saveHours(userId, { organizationId: org, days: week() })).toEqual({ error: 'No tienes permisos para modificar la agenda' })
      expect(await serviceFor([]).getHours(userId, org)).toEqual({ error: 'No tienes permisos para ver la agenda' })
      expect(await q(`select 1 from agenda_hours where organization_id=$1`, [org])).toEqual([])
    })

    it('la base rechaza horarios incoherentes aunque la aplicación falle', async () => {
      const org = await newOrg()
      const insert = (weekday: number, open: number | null, close: number | null) => q(`insert into agenda_hours(organization_id, weekday, open_minute, close_minute) values ($1,$2,$3,$4)`, [org, weekday, open, close])
      await expect(insert(1, 600, 600)).rejects.toMatchObject({ message: expect.stringMatching(/agenda_hours_range_check/) })
      await expect(insert(1, 600, 540)).rejects.toMatchObject({ message: expect.stringMatching(/agenda_hours_range_check/) })
      await expect(insert(1, 545, 600)).rejects.toMatchObject({ message: expect.stringMatching(/agenda_hours_range_check/) })
      await expect(insert(1, 540, 1500)).rejects.toMatchObject({ message: expect.stringMatching(/agenda_hours_range_check/) })
      await expect(insert(1, 540, null)).rejects.toMatchObject({ message: expect.stringMatching(/agenda_hours_range_check/) })
      await expect(insert(8, 540, 600)).rejects.toMatchObject({ message: expect.stringMatching(/agenda_hours_weekday_check/) })
      await expect(insert(1, null, null)).resolves.toBeDefined()
      await expect(insert(2, 0, 1440)).resolves.toBeDefined()
      await expect(insert(2, 540, 600)).rejects.toMatchObject({ message: expect.stringMatching(/agenda_hours_pkey|duplicate|unique/) })
    })

    it('al borrar la empresa se borra su horario, tiene RLS sin políticas y el SQL 007 se puede aplicar dos veces', async () => {
      const org = await newOrg()
      await agenda.saveHours(userId, { organizationId: org, days: week() })
      await q(`delete from organizations where id=$1`, [org])
      expect(await q(`select 1 from agenda_hours where organization_id=$1`, [org])).toEqual([])
      const [table] = await q<{ relrowsecurity: boolean }>(`select relrowsecurity from pg_class where relname='agenda_hours'`)
      expect(table.relrowsecurity).toBe(true)
      expect(await q(`select 1 from pg_policies where tablename='agenda_hours'`)).toEqual([])
      await expect(client.exec(readFileSync(resolve(process.cwd(), 'db/sql/007_agenda_hours.sql'), 'utf8'))).resolves.not.toThrow()
    })
  })

  describe('teléfono de contacto de la cita', () => {
    const phoneOf = async (id: string) => (await q<{ contact_phone: string | null }>(`select contact_phone from appointments where id=$1`, [id]))[0].contact_phone

    it('se guarda con el nombre de contacto y se ve en la cita', async () => {
      const org = await newOrg()
      const a = await create(org, { contactName: 'Ana', contactPhone: '+56 9 1234 5678' })
      expect(a.contactPhone).toBe('+56 9 1234 5678')
      expect(await phoneOf(a.id)).toBe('+56 9 1234 5678')
    })

    it('con un cliente registrado no se guarda: su teléfono se lee de la ficha', async () => {
      const org = await newOrg()
      const a = await create(org, { customerId: await newCustomer(org), contactPhone: '+56 9 1234 5678' })
      expect(await phoneOf(a.id)).toBeNull()
      expect(a.contactPhone).toBe('')
    })

    it('al editar se puede cambiar, quitar, o dejarlo sin teléfono', async () => {
      const org = await newOrg()
      const a = await create(org, { contactName: 'Ana', contactPhone: '911112222' })
      const edit = (over: Over) => agenda.update(userId, { ...input(org, { contactName: 'Ana', ...over }), appointmentId: a.id })
      await edit({ contactPhone: '933334444' })
      expect(await phoneOf(a.id)).toBe('933334444')
      await edit({ contactPhone: '   ' })
      expect(await phoneOf(a.id)).toBeNull()
    })

    it('un teléfono de más de 30 caracteres se rechaza, en la aplicación y en la base', async () => {
      const org = await newOrg()
      expect(await agenda.create(userId, input(org, { contactPhone: '9'.repeat(31) }))).toEqual({ error: 'El teléfono admite hasta 30 caracteres' })
      const a = await create(org)
      await expect(q(`update appointments set contact_phone=$2 where id=$1`, [a.id, '9'.repeat(31)])).rejects.toMatchObject({ message: expect.stringMatching(/appointments_contact_phone_check/) })
    })

    it('mover una cita (que reenvía todos sus datos) no le borra el teléfono', async () => {
      const org = await newOrg()
      const a = await create(org, { contactName: 'Ana', contactPhone: '+56 9 1234 5678' })
      await agenda.update(userId, { ...input(org, { contactName: a.contactName, contactPhone: a.contactPhone, time: '15:00' }), appointmentId: a.id })
      expect(await phoneOf(a.id)).toBe('+56 9 1234 5678')
    })
  })

  describe('recordatorios', () => {
    const reminders = async (org: string, range = 'manana', svc = agenda) => {
      const result = await svc.listReminders(userId, { organizationId: org, range })
      if (!('reminders' in result)) throw new Error(result.error)
      return result.reminders
    }
    const customerWith = async (org: string, name: string, phone: string | null) => (await q<{ id: string }>(`insert into customers(organization_id, name, phone) values ($1,$2,$3) returning id`, [org, name, phone]))[0].id
    const SUNDAY = '2026-11-29' // "mañana" respecto del reloj de las pruebas (sábado 28, 12:00)
    const MESSAGE = (who: string, who2 = 'nuestro equipo') => `Hola ${who}, te recordamos tu cita el domingo 29 de noviembre a las 10:00 con ${who2} en Org. Si no puedes asistir, avísanos con anticipación.`

    describe('qué citas aparecen', () => {
      it('"Mañana" trae las del día siguiente, no las de hoy ni las de pasado mañana, y en orden de hora', async () => {
        const org = await newOrg()
        await create(org, { title: 'Hoy', date: '2026-11-28', time: '17:00' })
        await create(org, { title: 'Tarde', date: SUNDAY, time: '16:00' })
        await create(org, { title: 'Temprano', date: SUNDAY, time: '08:30' })
        await create(org, { title: 'Pasado', date: '2026-11-30', time: '10:00' })
        const list = await reminders(org)
        expect(list.items.map((i) => i.title)).toEqual(['Temprano', 'Tarde'])
        expect([list.from, list.to]).toEqual([SUNDAY, SUNDAY])
      })

      it('"Próximos 2 días" suma el pasado mañana y "Próximos 7 días" llega a la semana', async () => {
        const org = await newOrg()
        for (const [title, date] of [['d29', '2026-11-29'], ['d30', '2026-11-30'], ['d05', '2026-12-05'], ['d06', '2026-12-06']]) await create(org, { title, date })
        expect((await reminders(org, '2dias')).items.map((i) => i.title)).toEqual(['d29', 'd30'])
        const week = await reminders(org, '7dias')
        expect(week.items.map((i) => i.title)).toEqual(['d29', 'd30', 'd05']) // el 6 ya queda fuera
        expect([week.from, week.to]).toEqual(['2026-11-29', '2026-12-05'])
      })

      it('solo las pendientes: una cancelada, atendida o ausente no se recuerda', async () => {
        const org = await newOrg()
        // Se fija el estado directo en la base: el servicio no deja marcar "atendida" o "ausente" una cita que aún no llega
        const status = async (title: string, next: 'canceled' | 'completed' | 'no_show') => q(`update appointments set status=$2 where id=$1`, [(await create(org, { title, date: SUNDAY })).id, next])
        await create(org, { title: 'Pendiente', date: SUNDAY, time: '12:00' })
        await status('Cancelada', 'canceled')
        await status('Atendida', 'completed')
        await status('Ausente', 'no_show')
        expect((await reminders(org)).items.map((i) => i.title)).toEqual(['Pendiente'])
      })

      it('"Hoy" trae solo las citas de hoy que aún no empiezan: ni las que ya pasaron ni las de mañana', async () => {
        const org = await newOrg()
        await create(org, { title: 'Ya pasó', date: '2026-11-28', time: '10:00' }) // son las 12:00 de allá
        await create(org, { title: 'Más tarde', date: '2026-11-28', time: '14:30' })
        await create(org, { title: 'Noche', date: '2026-11-28', time: '23:30' })
        await create(org, { title: 'Mañana', date: SUNDAY, time: '09:00' })
        const list = await reminders(org, 'hoy')
        expect(list.items.map((i) => i.title)).toEqual(['Más tarde', 'Noche'])
        expect([list.from, list.to]).toEqual(['2026-11-28', '2026-11-28'])
      })

      it('"Hoy" deja fuera una cita que empezó hace un minuto, pero incluye la que empieza en este mismo instante', async () => {
        const [late, exact] = [await newOrg(), await newOrg()] // dos empresas: dos citas tan juntas se cruzarían
        await create(late, { title: 'Hace un minuto', date: '2026-11-28', time: '11:59' })
        await create(exact, { title: 'Ahora', date: '2026-11-28', time: '12:00' })
        expect((await reminders(late, 'hoy')).items).toEqual([])
        expect((await reminders(exact, 'hoy')).items.map((i) => i.title)).toEqual(['Ahora'])
      })

      it('"Hoy" sin citas por llegar queda vacío', async () => {
        const org = await newOrg()
        await create(org, { title: 'Ya pasó', date: '2026-11-28', time: '09:00' })
        expect((await reminders(org, 'hoy')).items).toEqual([])
      })

      it('el día se cuenta en la zona de la empresa: de 00:00 a 23:59 de allá es mañana, y a las 00:00 siguientes ya es pasado mañana', async () => {
        const org = await newOrg()
        await create(org, { title: 'Hoy tarde', date: '2026-11-28', time: '23:30' }) // 02:30 UTC del 29: ya es "mañana" en UTC pero no allá
        await create(org, { title: 'Inicio del día', date: SUNDAY, time: '00:00' }) // justo en el borde de entrada
        await create(org, { title: 'Casi medianoche', date: SUNDAY, time: '23:30' }) // 02:30 UTC del 30
        await create(org, { title: 'Medianoche', date: '2026-11-30', time: '00:00' }) // justo en el borde de salida
        expect((await reminders(org)).items.map((i) => `${i.date} ${i.startTime} ${i.title}`)).toEqual([`${SUNDAY} 00:00 Inicio del día`, `${SUNDAY} 23:30 Casi medianoche`])
      })

      it('las citas de otra empresa nunca aparecen', async () => {
        const [mine, theirs] = [await newOrg(), await newOrg()]
        await create(theirs, { title: 'Ajena', date: SUNDAY })
        expect((await reminders(mine)).items).toEqual([])
      })

      it('un rango inválido se rechaza', async () => {
        expect(await agenda.listReminders(userId, { organizationId: await newOrg(), range: 'mes' })).toEqual({ error: 'Rango inválido' })
      })
    })

    describe('el mensaje y el teléfono', () => {
      it('con el texto por defecto: cliente, día, hora, profesional y nombre de la empresa', async () => {
        const org = await newOrg()
        const ana = await newResource(org, 'Ana')
        await create(org, { date: SUNDAY, contactName: 'Lucía', resourceId: ana.id })
        const [item] = (await reminders(org)).items
        expect(item.message).toBe(MESSAGE('Lucía', 'Ana'))
        expect(item).toMatchObject({ who: 'Lucía', resourceName: 'Ana', startTime: '10:00', endTime: '10:30' })
      })

      it('sin profesional dice "nuestro equipo", y sin nombre no deja "Hola ,"', async () => {
        const org = await newOrg()
        await create(org, { date: SUNDAY })
        const [item] = (await reminders(org)).items
        expect(item.message).toBe(MESSAGE('').replace('Hola ,', 'Hola,'))
        expect(item.who).toBeNull()
      })

      it('con cliente registrado: su nombre y su teléfono', async () => {
        const org = await newOrg()
        await create(org, { date: SUNDAY, customerId: await customerWith(org, 'María Pérez', '+56 9 1111 2222') })
        const [item] = (await reminders(org)).items
        expect(item).toMatchObject({ who: 'María Pérez', phoneStatus: 'ok', phoneFrom: 'cliente' })
        expect(item.message).toBe(MESSAGE('María Pérez'))
        expect(item.link).toBe(`https://wa.me/56911112222?text=${encodeURIComponent(item.message)}`)
      })

      it('sin cliente: el teléfono de contacto de la cita', async () => {
        const org = await newOrg()
        await create(org, { date: SUNDAY, contactName: 'Lucía', contactPhone: '9 8888 7777' })
        const [item] = (await reminders(org)).items
        expect(item).toMatchObject({ phoneStatus: 'ok', phoneFrom: 'cita' })
        expect(item.link).toMatch(/^https:\/\/wa\.me\/56988887777\?text=/)
      })

      it('un cliente sin teléfono NO usa el de la cita: son datos de personas distintas', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY, customerId: await customerWith(org, 'Sin fono', null) })
        await q(`update appointments set contact_phone='912345678' where id=$1`, [a.id]) // un resto de antes de elegir al cliente
        const [item] = (await reminders(org)).items
        expect(item).toMatchObject({ phoneStatus: 'missing', phoneFrom: null, link: null })
      })

      it('un teléfono que WhatsApp no puede usar se marca como inválido, y sin teléfono como faltante', async () => {
        const org = await newOrg()
        await create(org, { title: 'Fijo', date: SUNDAY, time: '09:00', contactPhone: '+56 2 2345 6789' })
        await create(org, { title: 'Basura', date: SUNDAY, time: '10:00', contactPhone: 'llamar luego' })
        await create(org, { title: 'Nada', date: SUNDAY, time: '11:00' })
        const byTitle = Object.fromEntries((await reminders(org)).items.map((i) => [i.title, i]))
        expect(byTitle.Fijo).toMatchObject({ phoneStatus: 'invalid', phoneFrom: 'cita', link: null })
        expect(byTitle.Basura).toMatchObject({ phoneStatus: 'invalid', link: null })
        expect(byTitle.Nada).toMatchObject({ phoneStatus: 'missing', phoneFrom: null, link: null })
        expect(byTitle.Nada.message).toContain('domingo 29 de noviembre') // aun sin teléfono, el mensaje se puede copiar
      })

      it('la hora y el día del mensaje son los de la zona de la empresa', async () => {
        const org = await newOrg()
        await create(org, { date: SUNDAY, time: '22:30' }) // 01:30 UTC del lunes
        const [item] = (await reminders(org)).items
        expect(item.message).toContain('domingo 29 de noviembre a las 22:30')
      })
    })

    describe('avisar y desavisar', () => {
      const mark = (org: string, appointmentId: string, svc = agenda) => svc.markReminderSent(userId, { organizationId: org, appointmentId })
      const unmark = (org: string, appointmentId: string, svc = agenda) => svc.unmarkReminderSent(userId, { organizationId: org, appointmentId })
      const only = async (org: string) => (await reminders(org)).items[0]
      const rows = async (id: string) => q<{ sent_by: string; starts_at: Date }>(`select sent_by, starts_at from appointment_reminders where appointment_id=$1`, [id])

      it('una cita nueva está sin avisar', async () => {
        const org = await newOrg()
        await create(org, { date: SUNDAY })
        expect(await only(org)).toMatchObject({ sentAt: null, sentByName: null, rescheduled: false })
      })

      it('al avisarla queda constancia de cuándo y quién', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY })
        expect(await mark(org, a.id)).toEqual({ ok: true })
        const item = await only(org)
        expect(item.sentAt).toBeTruthy()
        expect(item).toMatchObject({ sentByName: 'Dra. Paz', rescheduled: false })
        expect((await rows(a.id))[0].sent_by).toBe(userId)
      })

      it('avisar dos veces no duplica el registro', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY })
        await mark(org, a.id)
        await mark(org, a.id)
        expect(await rows(a.id)).toHaveLength(1)
      })

      it('si la cita cambia de hora, el aviso deja de valer y se vuelve a pedir; al avisar de nuevo vale otra vez', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY, time: '10:00' })
        await mark(org, a.id)
        await agenda.update(userId, { ...input(org, { date: SUNDAY, time: '15:00' }), appointmentId: a.id })
        expect(await only(org)).toMatchObject({ sentAt: null, sentByName: null, rescheduled: true, startTime: '15:00' })
        await mark(org, a.id)
        expect(await only(org)).toMatchObject({ rescheduled: false, sentByName: 'Dra. Paz' })
        expect(await only(org)).toMatchObject({ sentAt: expect.any(String) })
      })

      it('cambiar solo el título o las notas NO anula el aviso (la hora no cambió)', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY, time: '10:00' })
        await mark(org, a.id)
        await agenda.update(userId, { ...input(org, { date: SUNDAY, time: '10:00', title: 'Otro título', notes: 'Nota' }), appointmentId: a.id })
        expect(await only(org)).toMatchObject({ rescheduled: false, sentAt: expect.any(String) })
      })

      it('quitar la marca la deja sin avisar, y hacerlo dos veces no falla', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY })
        await mark(org, a.id)
        expect(await unmark(org, a.id)).toEqual({ ok: true })
        expect(await unmark(org, a.id)).toEqual({ ok: true })
        expect(await only(org)).toMatchObject({ sentAt: null, rescheduled: false })
        expect(await rows(a.id)).toEqual([])
      })

      it('no se avisa una cita cancelada, ni una que no existe, ni la de otra empresa', async () => {
        const [mine, theirs] = [await newOrg(), await newOrg()]
        const canceled = await create(mine, { date: SUNDAY })
        await agenda.setStatus(userId, { organizationId: mine, appointmentId: canceled.id, status: 'canceled' })
        expect(await mark(mine, canceled.id)).toEqual({ error: 'Solo se avisa una cita pendiente' })
        expect(await mark(mine, '99999999-9999-4999-8999-999999999999')).toEqual({ error: 'La cita no existe' })
        const foreign = await create(theirs, { date: SUNDAY })
        expect(await mark(mine, foreign.id)).toEqual({ error: 'La cita no existe' })
        expect(await unmark(mine, foreign.id)).toEqual({ error: 'La cita no existe' })
        expect(await rows(foreign.id)).toEqual([])
      })

      it('no se puede quitar el aviso de la cita de otra empresa', async () => {
        const [mine, theirs] = [await newOrg(), await newOrg()]
        const foreign = await create(theirs, { date: SUNDAY })
        await mark(theirs, foreign.id)
        await agendaRepository.clearReminder(mine, foreign.id) // aunque se intente a nivel de base de datos
        expect(await rows(foreign.id)).toHaveLength(1)
      })

      it('al eliminar la cita se borra su aviso', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY })
        await mark(org, a.id)
        await agenda.remove(userId, { organizationId: org, appointmentId: a.id })
        expect(await rows(a.id)).toEqual([])
      })

      it('un aviso de otra cita no se mezcla: cada una tiene el suyo', async () => {
        const org = await newOrg()
        const [a, b] = [await create(org, { title: 'A', date: SUNDAY, time: '09:00' }), await create(org, { title: 'B', date: SUNDAY, time: '11:00' })]
        await mark(org, a.id)
        const items = (await reminders(org)).items
        expect(items.map((i) => [i.title, i.sentAt !== null])).toEqual([['A', true], ['B', false]])
        void b
      })
    })

    describe('la plantilla del mensaje', () => {
      const save = (org: string, template: string | null, svc = agenda) => svc.saveReminderTemplate(userId, { organizationId: org, template })

      it('al principio rige el texto por defecto', async () => {
        const org = await newOrg()
        expect(await agenda.getReminderTemplate(userId, org)).toMatchObject({ usesDefaultTemplate: true, template: expect.stringContaining('te recordamos tu cita') })
        expect((await reminders(org)).usesDefaultTemplate).toBe(true)
      })

      it('una plantilla propia se guarda y es la que arma los mensajes', async () => {
        const org = await newOrg()
        await create(org, { date: SUNDAY, contactName: 'Lucía' })
        expect(await save(org, '  Hola {cliente} 👋 Te esperamos el {fecha} a las {hora}.  ')).toEqual({ template: 'Hola {cliente} 👋 Te esperamos el {fecha} a las {hora}.', usesDefaultTemplate: false })
        const list = await reminders(org)
        expect(list.usesDefaultTemplate).toBe(false)
        expect(list.items[0].message).toBe('Hola Lucía 👋 Te esperamos el domingo 29 de noviembre a las 10:00.')
        expect(new URL(list.items[0].link ?? 'https://x.test').searchParams.get('text')).toBeNull() // sin teléfono no hay enlace
      })

      it('el enlace lleva exactamente el mensaje de la plantilla, con emojis y saltos de línea', async () => {
        const org = await newOrg()
        await create(org, { date: SUNDAY, contactName: 'Lucía', contactPhone: '912345678' })
        await save(org, 'Hola {cliente} 👋\nTu cita: {fecha}, {hora}')
        const [item] = (await reminders(org)).items
        expect(new URL(item.link!).searchParams.get('text')).toBe('Hola Lucía 👋\nTu cita: domingo 29 de noviembre, 10:00')
      })

      it('una plantilla rota no se guarda y se conserva la anterior', async () => {
        const org = await newOrg()
        await save(org, 'Cita {fecha} a las {hora}')
        expect(await save(org, 'Hola {nombre}, {fecha} {hora}')).toMatchObject({ error: expect.stringMatching(/La variable \{nombre\} no existe/) })
        expect(await save(org, 'Sin fecha ni hora')).toEqual({ error: 'El mensaje debe incluir {fecha} y {hora}' })
        expect(await save(org, '   ')).toEqual({ error: 'Escribe el mensaje' })
        expect(await save(org, '{fecha} {hora} {cliente')).toEqual({ error: 'Hay una llave { } sin cerrar o de más' })
        expect((await agenda.getReminderTemplate(userId, org))).toEqual({ template: 'Cita {fecha} a las {hora}', usesDefaultTemplate: false })
      })

      it('con null se vuelve al texto por defecto', async () => {
        const org = await newOrg()
        await save(org, 'Cita {fecha} a las {hora}')
        expect(await save(org, null)).toMatchObject({ usesDefaultTemplate: true, template: expect.stringContaining('te recordamos tu cita') })
        expect(await agenda.getReminderTemplate(userId, org)).toMatchObject({ usesDefaultTemplate: true })
        expect(await q(`select 1 from agenda_settings where organization_id=$1 and reminder_template is null`, [org])).toHaveLength(1)
      })

      it('guardar dos veces actualiza, no duplica', async () => {
        const org = await newOrg()
        await save(org, 'Uno {fecha} {hora}')
        await save(org, 'Dos {fecha} {hora}')
        expect(await q(`select 1 from agenda_settings where organization_id=$1`, [org])).toHaveLength(1)
        expect((await agenda.getReminderTemplate(userId, org))).toMatchObject({ template: 'Dos {fecha} {hora}' })
      })

      it('cada empresa tiene la suya', async () => {
        const [a, b] = [await newOrg(), await newOrg()]
        await save(a, 'Solo de A {fecha} {hora}')
        expect(await agenda.getReminderTemplate(userId, b)).toMatchObject({ usesDefaultTemplate: true })
      })

      it('la base rechaza una plantilla vacía o de más de 1000 caracteres aunque la aplicación falle', async () => {
        const org = await newOrg()
        const put = (value: string) => q(`insert into agenda_settings(organization_id, reminder_template) values ($1,$2) on conflict (organization_id) do update set reminder_template=excluded.reminder_template`, [org, value])
        await expect(put('   ')).rejects.toMatchObject({ message: expect.stringMatching(/agenda_settings_template_check/) })
        await expect(put('x'.repeat(1001))).rejects.toMatchObject({ message: expect.stringMatching(/agenda_settings_template_check/) })
        await expect(put('x'.repeat(1000))).resolves.toBeDefined()
      })
    })

    describe('permisos y base de datos', () => {
      it('ver la lista y la plantilla pide permiso de lectura; avisar, desavisar y guardar la plantilla, el de escritura', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY })
        const reader = serviceFor(['gestion.agenda.read'])
        const writer = serviceFor(['gestion.agenda.write'])
        const nobody = serviceFor([])
        expect((await reminders(org, 'manana', reader)).items).toHaveLength(1)
        expect(await reader.getReminderTemplate(userId, org)).toMatchObject({ usesDefaultTemplate: true })
        expect(await reader.markReminderSent(userId, { organizationId: org, appointmentId: a.id })).toEqual({ error: 'No tienes permisos para modificar la agenda' })
        expect(await reader.unmarkReminderSent(userId, { organizationId: org, appointmentId: a.id })).toEqual({ error: 'No tienes permisos para modificar la agenda' })
        expect(await reader.saveReminderTemplate(userId, { organizationId: org, template: null })).toEqual({ error: 'No tienes permisos para modificar la agenda' })
        expect(await writer.listReminders(userId, { organizationId: org, range: 'manana' })).toEqual({ error: 'No tienes permisos para ver la agenda' })
        expect(await nobody.listReminders(userId, { organizationId: org, range: 'manana' })).toEqual({ error: 'No tienes permisos para ver la agenda' })
        expect(await nobody.getReminderTemplate(userId, org)).toEqual({ error: 'No tienes permisos para ver la agenda' })
        expect(await q(`select 1 from appointment_reminders where appointment_id=$1`, [a.id])).toEqual([])
      })

      it('las tablas nuevas tienen RLS sin políticas y el SQL 008 se puede aplicar dos veces', async () => {
        for (const table of ['agenda_settings', 'appointment_reminders']) {
          expect((await q<{ relrowsecurity: boolean }>(`select relrowsecurity from pg_class where relname=$1`, [table]))[0].relrowsecurity).toBe(true)
          expect(await q(`select 1 from pg_policies where tablename=$1`, [table])).toEqual([])
        }
        await expect(client.exec(readFileSync(resolve(process.cwd(), 'db/sql/008_agenda_reminders.sql'), 'utf8'))).resolves.not.toThrow()
      })

      it('al borrar la empresa se borran sus ajustes y avisos', async () => {
        const org = await newOrg()
        const a = await create(org, { date: SUNDAY })
        await agenda.markReminderSent(userId, { organizationId: org, appointmentId: a.id })
        await agenda.saveReminderTemplate(userId, { organizationId: org, template: 'X {fecha} {hora}' })
        await q(`delete from organizations where id=$1`, [org])
        expect(await q(`select 1 from appointment_reminders where organization_id=$1`, [org])).toEqual([])
        expect(await q(`select 1 from agenda_settings where organization_id=$1`, [org])).toEqual([])
      })
    })
  })

  describe('permisos', () => {
    it('quien solo puede leer ve la agenda y los profesionales, pero no modifica nada', async () => {
      const org = await newOrg()
      const a = await create(org)
      const reader = serviceFor(['gestion.agenda.read'])
      expect(await reader.list(userId, { organizationId: org, from: '2026-11-28', to: '2026-11-28' })).toHaveProperty('appointments')
      expect(await reader.listResources(userId, org)).toHaveProperty('resources')
      const denied = { error: 'No tienes permisos para modificar la agenda' }
      expect(await reader.create(userId, input(org, { time: '15:00' }))).toEqual(denied)
      expect(await reader.update(userId, { ...input(org), appointmentId: a.id })).toEqual(denied)
      expect(await reader.setStatus(userId, { organizationId: org, appointmentId: a.id, status: 'canceled' })).toEqual(denied)
      expect(await reader.remove(userId, { organizationId: org, appointmentId: a.id })).toEqual(denied)
      expect(await reader.createResource(userId, { organizationId: org, name: 'X', color: 'red' })).toEqual(denied)
      expect((await list(org, '2026-11-28')).appointments).toHaveLength(1)
    })

    it('sin permisos no se ve nada', async () => {
      const org = await newOrg()
      const nobody = serviceFor([])
      expect(await nobody.list(userId, { organizationId: org, from: '2026-11-28', to: '2026-11-28' })).toEqual({ error: 'No tienes permisos para ver la agenda' })
      expect(await nobody.listResources(userId, org)).toEqual({ error: 'No tienes permisos para ver la agenda' })
    })
  })

  describe('repositorio: aislamiento por empresa (defensa en profundidad, sin pasar por el servicio)', () => {
    it('ninguna operación toca ni ve una cita de otra empresa', async () => {
      const mine = await newOrg()
      const theirs = await newOrg()
      const foreign = await create(theirs, { title: 'Ajena' })
      const patch = { resourceId: null, customerId: null, title: 'Hackeada', contactName: null, contactPhone: null, notes: null, startsAt: new Date('2026-11-28T20:00:00Z'), endsAt: new Date('2026-11-28T21:00:00Z') }

      expect(await agendaRepository.findById(mine, foreign.id)).toBeUndefined()
      expect(await agendaRepository.update(mine, foreign.id, patch)).toBeUndefined()
      expect(await agendaRepository.setStatus(mine, foreign.id, 'canceled')).toBeUndefined()
      expect(await agendaRepository.remove(mine, foreign.id)).toBe(false)
      expect(await agendaRepository.findOverlapCandidates(mine, new Date('2026-11-28T00:00:00Z'), new Date('2026-11-29T00:00:00Z'), null)).toEqual([])
      expect(await agendaRepository.findRange(mine, new Date('2026-11-28T00:00:00Z'), new Date('2026-11-29T00:00:00Z'), undefined)).toEqual([])

      expect(await q(`select title, status from appointments where id=$1`, [foreign.id])).toEqual([{ title: 'Ajena', status: 'scheduled' }]) // intacta
    })

    it('un profesional o un cliente de otra empresa no se reconoce', async () => {
      const mine = await newOrg()
      const theirs = await newOrg()
      const resource = await newResource(theirs, 'Ajeno')
      const customer = await newCustomer(theirs)
      expect(await agendaRepository.findResource(mine, resource.id)).toBeUndefined()
      expect(await agendaRepository.updateResource(mine, resource.id, 'X', 'red')).toBeUndefined()
      expect(await agendaRepository.setResourceActive(mine, resource.id, false)).toBeUndefined()
      expect(await agendaRepository.customerExists(mine, customer)).toBe(false)
      expect(await agendaRepository.customerExists(theirs, customer)).toBe(true)
      expect((await agendaRepository.findResources(mine, true))).toEqual([])
    })
  })

  describe('restricciones de la base (defensa por si la aplicación falla)', () => {
    const insert = (org: string, over: Record<string, unknown> = {}) =>
      q(
        `insert into appointments(organization_id, resource_id, customer_id, title, starts_at, ends_at, status)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [org, over.resource ?? null, over.customer ?? null, over.title ?? 'T', over.starts ?? '2026-11-28T13:00:00Z', over.ends ?? '2026-11-28T14:00:00Z', over.status ?? 'scheduled'],
      )

    it('una cita que termina antes de empezar, o dura más de 24 horas, se rechaza', async () => {
      const org = await newOrg()
      await expect(insert(org, { ends: '2026-11-28T12:00:00Z' })).rejects.toMatchObject({ message: expect.stringMatching(/appointments_range_check/) })
      await expect(insert(org, { ends: '2026-11-29T13:00:01Z' })).rejects.toMatchObject({ message: expect.stringMatching(/appointments_range_check/) })
      await expect(insert(org, { ends: '2026-11-29T13:00:00Z' })).resolves.toBeTruthy() // exactamente 24 h
    })

    it('un estado inventado o un título vacío se rechazan', async () => {
      const org = await newOrg()
      await expect(insert(org, { status: 'paid' })).rejects.toMatchObject({ message: expect.stringMatching(/appointments_status_check/) })
      await expect(insert(org, { title: '   ' })).rejects.toMatchObject({ message: expect.stringMatching(/appointments_title_check/) })
    })

    it('un profesional o un cliente de OTRA empresa se rechazan por clave foránea', async () => {
      const mine = await newOrg()
      const theirs = await newOrg()
      const foreignResource = (await q<{ id: string }>(`insert into agenda_resources(organization_id, name) values ($1,'Ajeno') returning id`, [theirs]))[0].id
      const foreignCustomer = await newCustomer(theirs)
      await expect(insert(mine, { resource: foreignResource })).rejects.toMatchObject({ message: expect.stringMatching(/appointments_resource_fkey/) })
      await expect(insert(mine, { customer: foreignCustomer })).rejects.toMatchObject({ message: expect.stringMatching(/appointments_customer_fkey/) })
    })

    it('un color fuera de la paleta o un nombre vacío de profesional se rechazan', async () => {
      const org = await newOrg()
      await expect(q(`insert into agenda_resources(organization_id, name, color) values ($1,'X','fucsia')`, [org])).rejects.toMatchObject({ message: expect.stringMatching(/agenda_resources_color_check/) })
      await expect(q(`insert into agenda_resources(organization_id, name) values ($1,'  ')`, [org])).rejects.toMatchObject({ message: expect.stringMatching(/agenda_resources_name_check/) })
    })

    it('dos profesionales activos con el mismo nombre se rechazan, aunque cambien mayúsculas o espacios', async () => {
      const org = await newOrg()
      await q(`insert into agenda_resources(organization_id, name) values ($1,'Ana')`, [org])
      await expect(q(`insert into agenda_resources(organization_id, name) values ($1,'  ANA ')`, [org])).rejects.toMatchObject({ message: expect.stringMatching(/agenda_resources_active_name_key|duplicate|unique/) })
    })

    it('al borrar una empresa se borran sus citas y profesionales', async () => {
      const org = await newOrg()
      await create(org)
      await newResource(org, 'Ana')
      await q(`delete from organizations where id=$1`, [org])
      expect(await q(`select 1 from appointments where organization_id=$1`, [org])).toEqual([])
      expect(await q(`select 1 from agenda_resources where organization_id=$1`, [org])).toEqual([])
    })

    it('las tablas tienen RLS activado y ninguna política: solo el servidor las usa', async () => {
      const tables = await q<{ relname: string; relrowsecurity: boolean }>(`select relname, relrowsecurity from pg_class where relname in ('appointments','agenda_resources')`)
      expect(tables.map((t) => t.relrowsecurity)).toEqual([true, true])
      expect(await q(`select 1 from pg_policies where tablename in ('appointments','agenda_resources')`)).toEqual([])
    })

    it('el SQL 006 se puede aplicar dos veces', async () => {
      const file = readFileSync(resolve(process.cwd(), 'db/sql/006_agenda.sql'), 'utf8')
      await expect(client.exec(file)).resolves.not.toThrow()
    })
  })
})

describe.skipIf(!hasPglite)('Agenda de hoy (panel de inicio) contra Postgres real', () => {
  const todayOf = async (org: string, svc = agenda) => svc.todaySummary(userId, org)
  const setStatus = (id: string, status: string) => q(`update appointments set status=$2 where id=$1`, [id, status])

  it('cuenta las citas de hoy por estado y dice cuál sigue', async () => {
    clock = new Date('2026-11-28T15:00:00Z') // 12:00 en Santiago
    const org = await newOrg()
    const done = await create(org, { time: '09:00', title: 'Hecha' })
    await setStatus(done.id, 'completed')
    await create(org, { time: '12:30', title: 'Próxima' })
    await create(org, { time: '14:00', title: 'Más tarde' })
    const canceled = await create(org, { time: '16:00', title: 'Cancelada' })
    await setStatus(canceled.id, 'canceled')

    const today = await todayOf(org)
    expect(today).toMatchObject({ date: '2026-11-28', total: 4, completed: 1, scheduled: 2, canceled: 1, noShow: 0, pastOpen: 0 })
    expect(today?.next).toMatchObject({ title: 'Próxima', startTime: '12:30', endTime: '13:00', inProgress: false })
  })

  it('una cita ya empezada y sin terminar es "en curso"', async () => {
    clock = new Date('2026-11-28T15:00:00Z')
    const org = await newOrg()
    await create(org, { time: '11:45', durationMinutes: 30, title: 'En curso' })
    await create(org, { time: '13:00', title: 'Luego' })
    expect((await todayOf(org))?.next).toMatchObject({ title: 'En curso', inProgress: true })
  })

  it('las pendientes que ya terminaron y nadie cerró se cuentan aparte, y no son la próxima', async () => {
    clock = new Date('2026-11-28T15:00:00Z')
    const org = await newOrg()
    await create(org, { time: '08:00', title: 'Olvidada 1' })
    await create(org, { time: '09:00', title: 'Olvidada 2' })
    await create(org, { time: '17:00', title: 'Tarde' })
    const today = await todayOf(org)
    expect(today).toMatchObject({ scheduled: 3, pastOpen: 2 })
    expect(today?.next?.title).toBe('Tarde')
  })

  it('sin citas pendientes por delante, no hay próxima', async () => {
    clock = new Date('2026-11-28T15:00:00Z')
    const org = await newOrg()
    const a = await create(org, { time: '09:00' })
    await setStatus(a.id, 'completed')
    expect((await todayOf(org))).toMatchObject({ total: 1, next: null, pastOpen: 0 })
  })

  it('con el cliente registrado dice con quién; si no, usa el nombre libre', async () => {
    clock = new Date('2026-11-28T15:00:00Z')
    const org = await newOrg()
    const customer = await newCustomer(org, 'María Pérez')
    await create(org, { time: '13:00', customerId: customer })
    expect((await todayOf(org))?.next?.who).toBe('María Pérez')

    const other = await newOrg()
    await create(other, { time: '13:00', contactName: 'Juan Libre' })
    expect((await todayOf(other))?.next?.who).toBe('Juan Libre')
  })

  it('no cuenta lo de ayer ni lo de mañana, ni la que empezó ayer y termina hoy', async () => {
    clock = new Date('2026-11-28T15:00:00Z')
    const org = await newOrg()
    await create(org, { date: '2026-11-27', time: '10:00', title: 'Ayer' })
    await create(org, { date: '2026-11-27', time: '23:30', durationMinutes: 60, title: 'Cruza la medianoche' })
    await create(org, { date: '2026-11-29', time: '10:00', title: 'Mañana' })
    expect(await todayOf(org)).toMatchObject({ total: 0, next: null })
  })

  it('"hoy" es el día de la empresa, no el del servidor', async () => {
    clock = new Date('2026-11-28T23:30:00Z') // 20:30 del 28 en Santiago, pero ya es 29 en Tokio
    const org = await newOrg()
    await create(org, { date: '2026-11-28', time: '10:00', title: 'Del 28' })
    expect((await todayOf(org))?.total).toBe(1)
    expect(await todayOf(org, serviceFor(ALL, 'Asia/Tokyo'))).toMatchObject({ date: '2026-11-29', total: 0 })
  })

  it('sin permiso de agenda no devuelve nada', async () => {
    clock = new Date('2026-11-28T15:00:00Z')
    const org = await newOrg()
    await create(org, { time: '13:00' })
    expect(await todayOf(org, serviceFor([]))).toBeNull()
  })

  it('no mezcla empresas', async () => {
    clock = new Date('2026-11-28T15:00:00Z')
    const org = await newOrg()
    await create(org, { time: '13:00' })
    expect((await todayOf(await newOrg()))?.total).toBe(0)
  })
})

