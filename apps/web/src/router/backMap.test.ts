import { describe, expect, it } from 'vitest';
import { isHubRoute, parentRouteFor } from './backMap';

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
    expect(parentRouteFor('support')).toBe('/more');
  });

  it('returns null for hub root screens, onboarding, and unknown routes', () => {
    expect(parentRouteFor('budget')).toBeNull();
    expect(parentRouteFor('savings')).toBeNull();
    expect(parentRouteFor('stats')).toBeNull();
    expect(parentRouteFor('more')).toBeNull();
    expect(parentRouteFor('onboarding')).toBeNull();
    expect(parentRouteFor(undefined)).toBeNull();
  });

  it('centralizes HubButton visibility metadata per route', () => {
    expect(isHubRoute('budget')).toBe(true);
    expect(isHubRoute('backup')).toBe(true);
    expect(isHubRoute('onboarding')).toBe(false);
    expect(isHubRoute('log')).toBe(false);
    expect(isHubRoute('support')).toBe(false);
    expect(isHubRoute('unknown')).toBe(false);
  });
});
