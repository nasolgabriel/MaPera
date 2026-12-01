import { describe, expect, it } from 'vitest';
import { parentRouteFor } from './backMap';

describe('router/backMap', () => {
  it('maps every sub-screen to its parent route', () => {
    expect(parentRouteFor('caps')).toBe('/');
    expect(parentRouteFor('card')).toBe('/');
    expect(parentRouteFor('log')).toBe('/');
    expect(parentRouteFor('growth')).toBe('/savings');
    expect(parentRouteFor('accounts')).toBe('/more');
    expect(parentRouteFor('items')).toBe('/more');
    expect(parentRouteFor('discounts')).toBe('/more');
    expect(parentRouteFor('lock')).toBe('/more');
    expect(parentRouteFor('backup')).toBe('/more');
  });

  it('returns null for hub root screens and unknown routes', () => {
    expect(parentRouteFor('budget')).toBeNull();
    expect(parentRouteFor('savings')).toBeNull();
    expect(parentRouteFor('stats')).toBeNull();
    expect(parentRouteFor('more')).toBeNull();
    expect(parentRouteFor(undefined)).toBeNull();
  });
});
