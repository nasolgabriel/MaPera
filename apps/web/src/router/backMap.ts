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
    case 'support':
      return '/more';
    default:
      return null;
  }
}
