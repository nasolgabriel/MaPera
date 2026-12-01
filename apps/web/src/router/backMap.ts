export function parentRouteFor(routeName: string | symbol | null | undefined): string | null {
  switch (routeName) {
    case 'caps':
    case 'card':
    case 'log':
      return '/';
    case 'growth':
      return '/savings';
    case 'accounts':
    case 'items':
    case 'discounts':
    case 'lock':
    case 'backup':
      return '/more';
    default:
      return null;
  }
}
