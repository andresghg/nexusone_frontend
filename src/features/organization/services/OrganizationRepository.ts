import 'server-only'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { organizations, organizationMembers, organizationModules } from '@/db/schema'
import { TRIAL_DAYS } from '@/features/subscriptions/constants'
import type { ModuleRecord } from '@/features/subscriptions/types/subscription'
import { initialModuleRows } from '@/features/subscriptions/utils/trial'

export type OrganizationData = {
  name: string
  legalName: string | null
  taxId: string | null
  businessActivity: string | null
  address: string | null
  commune: string | null
  region: string | null
  phone: string | null
  contactEmail: string | null
}

export type OrganizationWithRole = Omit<
  typeof organizations.$inferSelect,
  'createdAt' | 'updatedAt' | 'ownerUserId'
> & { role: string }

export interface IOrganizationRepository {
  findByUserAndId(userId: string, organizationId: string): Promise<OrganizationWithRole | undefined>
  slugExists(slug: string): Promise<boolean>
  create(input: OrganizationData & { slug: string; ownerUserId: string }): Promise<{ id: string; slug: string }>
  /** Todos los módulos guardados de la empresa, con hasta cuándo están pagados. */
  findModules(organizationId: string): Promise<ModuleRecord[]>
  update(id: string, data: OrganizationData): Promise<void>
  findAllByUserId(userId: string): Promise<OrganizationWithRole[]>
  findByUserAndSlug(userId: string, slug: string): Promise<OrganizationWithRole | undefined>
}

class OrganizationRepository implements IOrganizationRepository {
 async findByUserAndId(userId: string, organizationId: string) {
  const membership = await db.query.organizationMembers.findFirst({
    where: { userId, organizationId },
    with: {
      organization: { columns: { createdAt: false, updatedAt: false, ownerUserId: false } },
    },
  })
  if (!membership?.organization) return undefined
  return { ...membership.organization, role: membership.role }
}

async create(input: OrganizationData & { slug: string; ownerUserId: string }) {
  return db.transaction(async (tx) => {
    const [org] = await tx
      .insert(organizations)
      .values(input) // el resto del método queda igual (owner + módulos)
      .returning({ id: organizations.id, slug: organizations.slug })

      // Si el trigger add_org_owner ya lo insertó, onConflictDoNothing evita el duplicado
      await tx.insert(organizationMembers)
        .values({ organizationId: org.id, userId: input.ownerUserId, role: 'owner' })
        .onConflictDoNothing()

      // Sin prueba gratis la empresa nace sin módulos: se contratan desde Suscripción
      const modules = initialModuleRows(new Date(), TRIAL_DAYS)
      if (modules.length > 0) {
        await tx.insert(organizationModules).values(
          modules.map((module) => ({ organizationId: org.id, moduleKey: module.moduleKey, paidUntil: module.paidUntil })),
        )
      }
      return org
    })
  }

  async slugExists(slug: string) {
    const row = await db.query.organizations.findFirst({
      where: { slug },
      columns: { id: true },
    })
    return !!row
  }

  async findModules(organizationId: string): Promise<ModuleRecord[]> {
    return db
      .select({
        moduleKey: organizationModules.moduleKey,
        enabled: organizationModules.enabled,
        paidUntil: organizationModules.paidUntil,
      })
      .from(organizationModules)
      .where(eq(organizationModules.organizationId, organizationId))
  }

  async update(id: string, data: OrganizationData) {
    await db.update(organizations)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(organizations.id, id))
  }

  async findAllByUserId(userId: string) {
  const memberships = await db.query.organizationMembers.findMany({
    where: { userId },
    with: {
      organization: { columns: { createdAt: false, updatedAt: false, ownerUserId: false } },
    },
    orderBy: { createdAt: 'asc' },
  })
  return memberships.flatMap((m) =>
    m.organization ? [{ ...m.organization, role: m.role }] : [],
  )
  }

  // Una sola consulta: la membresía del usuario cuya empresa tiene ese slug (antes eran dos en cadena).
  async findByUserAndSlug(userId: string, slug: string) {
    const membership = await db.query.organizationMembers.findFirst({
      where: { userId, organization: { slug } },
      with: {
        organization: { columns: { createdAt: false, updatedAt: false, ownerUserId: false } },
      },
    })
    if (!membership?.organization) return undefined
    return { ...membership.organization, role: membership.role }
  }
}

export const organizationRepository = new OrganizationRepository()

