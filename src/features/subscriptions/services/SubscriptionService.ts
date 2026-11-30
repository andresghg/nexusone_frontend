import 'server-only'
import { organizationRepository, type IOrganizationRepository } from '@/features/organization/services/OrganizationRepository'
import { accessService, type IAccessResolver } from '@/features/organization/services/AccessService'
import type { SubscriptionOverview } from '../types/subscription'
import { buildSubscriptionOverview } from '../utils/subscriptionOverview'

export type SubscriptionView = { overview: SubscriptionOverview; canPay: boolean }

export class SubscriptionService {
  constructor(
    private readonly organizations: Pick<IOrganizationRepository, 'findModules'>,
    private readonly access: IAccessResolver,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Estado de cada módulo de la empresa. Lo ven propietarios y administradores; solo el propietario puede
   * contratar y renovar (`canPay`). Sin permiso, devuelve null.
   */
  async overview(userId: string, organizationId: string): Promise<SubscriptionView | null> {
    const access = await this.access.authorize(userId, organizationId, 'config.suscripcion.read')
    if (!access) return null

    const records = await this.organizations.findModules(access.organizationId)
    return { overview: buildSubscriptionOverview(records, this.now()), canPay: access.role === 'owner' }
  }
}

export const subscriptionService = new SubscriptionService(organizationRepository, accessService)
