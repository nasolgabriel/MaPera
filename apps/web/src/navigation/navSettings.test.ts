import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NAV_PREFERENCES,
  PLUS_HOLD_OPTIONS,
  plusHoldOptionFor,
  readNavPreferences,
  writeNavPreferences,
} from './navSettings';

describe('navSettings', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to gold + style and Fare Discount hold shortcut', () => {
    expect(readNavPreferences()).toEqual(DEFAULT_NAV_PREFERENCES);
    expect(DEFAULT_NAV_PREFERENCES).toEqual({
      plusStyle: 'gold',
      plusHoldAction: 'discounts',
    });
  });

  it('persists and reads back valid preferences', () => {
    writeNavPreferences({ plusStyle: 'navy', plusHoldAction: 'hub' });
    expect(readNavPreferences()).toEqual({ plusStyle: 'navy', plusHoldAction: 'hub' });

    writeNavPreferences({ plusStyle: 'gold', plusHoldAction: 'none' });
    expect(readNavPreferences()).toEqual({ plusStyle: 'gold', plusHoldAction: 'none' });
  });

  it('falls back gracefully on corrupt or invalid stored values', () => {
    window.localStorage.setItem('mapera.nav.v1', '{bad json');
    expect(readNavPreferences()).toEqual(DEFAULT_NAV_PREFERENCES);

    window.localStorage.setItem(
      'mapera.nav.v1',
      JSON.stringify({ plusStyle: 'neon', plusHoldAction: 'bogus' }),
    );
    expect(readNavPreferences()).toEqual(DEFAULT_NAV_PREFERENCES);

    window.localStorage.setItem(
      'mapera.nav.v1',
      JSON.stringify({ plusStyle: 'navy', plusHoldAction: 'unknown' }),
    );
    expect(readNavPreferences()).toEqual({ plusStyle: 'navy', plusHoldAction: 'discounts' });
  });

  it('maps every hold option id cleanly', () => {
    expect(PLUS_HOLD_OPTIONS.map((o) => o.id)).toEqual([
      'discounts',
      'hub',
      'caps',
      'accounts',
      'items',
      'card',
      'none',
    ]);
    expect(plusHoldOptionFor('discounts').routeName).toBe('discounts');
    expect(plusHoldOptionFor('hub').routeName).toBeNull();
    expect(plusHoldOptionFor('none').routeName).toBeNull();
  });
});
