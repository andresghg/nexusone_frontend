'use client'

import { useMemo, type ReactNode } from 'react'
import { TooltipProvider } from '@/shared/components/ui/tooltip'
import { AppNavbar } from '@/shared/components/navigation/AppNavbar'
import { AppSidebar } from '@/shared/components/navigation/AppSidebar'
import { navigationConfig } from '@/config/navigation'
import { useResolved } from '@/hooks/use-resolved'
import { useSidebarState } from '@/hooks/use-sidebar-state'
import { useTheme } from '@/hooks/use-theme'
import { filterByPermissions, withBasePath } from '@/lib/navigation-utils'
import { cn } from '@/lib/utils'
import type { OrganizationOption } from '@/shared/components/navigation/OrganizationSwitcher'
import type { CurrentUser } from '@/shared/types/CurrentUser'
import type { AppNotification } from '@/features/notifications/types/notification'
import { SubscriptionBanner } from '@/features/subscriptions/components/SubscriptionBanner'
import type { SubscriptionAlert } from '@/features/subscriptions/types/subscription'
import { usePathname } from 'next/navigation'
import { isBranch, type Permission, type NavigationGroup, type NavigationItem } from '@/types/navigation'



/**
 * ============================================================================
 * Shell interactivo del dashboard ("use client").
 * ----------------------------------------------------------------------------
 * `app/(dashboard)/layout.tsx` (Server Component) obtiene la sesión y pasa
 * `permissions` aquí (datos serializables). Este shell combina esos permisos
 * con la configuración de navegación (que incluye componentes de ícono, no
 * serializables a través del límite server/client) y maneja lo que necesita
 * el navegador: pathname, estado del sidebar y tema.
 *
 * Así el layout de la ruta NO se convierte en Client Component innecesariamente:
 * solo este shell interactivo lo es.
 * ============================================================================
 */
interface DashboardShellProps {
  slug: string
  organizations: OrganizationOption[]
  canCreateOrganization: boolean
  permissions: Permission[]
  children: ReactNode
  currentUser: CurrentUser
  /**
   * Lo que el servidor calcula "después" (stock bajo y avisos de la campana): llega por streaming y no retrasa el primer
   * pintado del menú ni de la página. Hasta que llega, el menú se ve sin insignia y la campana sin avisos.
   */
  deferred: Promise<ShellDeferred>
  subscriptionAlerts: SubscriptionAlert[]
}

export type ShellDeferred = { lowStockCount: number; notifications: AppNotification[] }
const NO_DEFERRED: ShellDeferred = { lowStockCount: 0, notifications: [] }

export function DashboardShell({ slug, organizations, canCreateOrganization, permissions, children, currentUser, deferred, subscriptionAlerts }: DashboardShellProps) {
  const { lowStockCount, notifications } = useResolved(deferred, NO_DEFERRED)
  const basePath = `/dashboard/${slug}`
  const { theme, toggleTheme } = useTheme()
  const pathname = usePathname()

  const groups = useMemo(() => {
  const filtered = filterByPermissions(navigationConfig, permissions)

  const withBadges: NavigationGroup[] = filtered.map((group) => ({
    ...group,
    items: group.items.map((item): NavigationItem => {
      if (!isBranch(item)) return item

      return {
        ...item,
        children: item.children.map((child) =>
          child.id === 'pos-inventario'
            ? {
                ...child,
                badge:
                  lowStockCount > 0
                    ? {
                        label: String(lowStockCount),
                        variant: 'destructive' as const,
                      }
                    : undefined,
              }
            : child,
        ),
      }
    }),
  }))

  return withBasePath(withBadges, basePath)
}, [permissions, basePath, lowStockCount])

  const sidebar = useSidebarState(groups, basePath)

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background">
        <AppSidebar
          groups={groups}
          pathname={pathname}
          collapsed={sidebar.collapsed}
          onToggleCollapsed={sidebar.toggleCollapsed}
          mobileOpen={sidebar.mobileOpen}
          onCloseMobile={sidebar.closeMobile}
          isGroupOpen={sidebar.isGroupOpen}
          onToggleGroup={sidebar.toggleGroup}
          organizations={organizations}
          currentSlug={slug}
          canCreateOrganization={canCreateOrganization}
        />

        <div
          className={cn(
            'flex min-h-screen flex-col transition-[padding] duration-200 ease-out',
            sidebar.collapsed ? 'lg:pl-16' : 'lg:pl-64',
          )}
        >
          <AppNavbar
            groups={groups}
            basePath={basePath}
            onOpenMobile={sidebar.openMobile}
            theme={theme}
            onToggleTheme={toggleTheme}
            currentUser={currentUser}
            notifications={notifications}
          />

          {subscriptionAlerts.length > 0 && (
            <div className="px-4 pt-4 md:px-6 lg:px-8">
              <SubscriptionBanner alerts={subscriptionAlerts} />
            </div>
          )}

          <main id="main-content" className="flex-1 p-4 md:p-6 lg:p-8">
            {children}
          </main>
        </div>
      </div>
    </TooltipProvider>
  )
}
