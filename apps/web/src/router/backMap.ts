export interface AppRouteMeta {
  parent: string | null;
  showHub: boolean;
}

export const ROUTE_META = {
  budget: { parent: null, showHub: true },
  onboarding: { parent: null, showHub: false },
  savings: { parent: null, showHub: true },
  growth: { parent: '/savings', showHub: true },
  stats: { parent: null, showHub: true },
  more: { parent: null, showHub: true },
  caps: { parent: '/', showHub: true },
  card: { parent: '/', showHub: true },
  items: { parent: '/more', showHub: true },
  accounts: { parent: '/more', showHub: true },
  discounts: { parent: '/more', showHub: true },
  log: { parent: '/', showHub: false },
  lock: { parent: '/more', showHub: true },
  backup: { parent: '/more', showHub: true },
  support: { parent: '/more', showHub: false },
} as const satisfies Record<string, AppRouteMeta>;

export type AppRouteName = keyof typeof ROUTE_META;

export function routeMetaFor(routeName: string | symbol | null | undefined): AppRouteMeta | null {
  if (typeof routeName !== 'string') return null;
  return (ROUTE_META as Record<string, AppRouteMeta>)[routeName] ?? null;
}

export function parentRouteFor(routeName: string | symbol | null | undefined): string | null {
  return routeMetaFor(routeName)?.parent ?? null;
}

export function isHubRoute(routeName: string | symbol | null | undefined): boolean {
  return routeMetaFor(routeName)?.showHub === true;
}
