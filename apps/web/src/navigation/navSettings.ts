import { readStorageItem, writeStorageItem } from '../utils/storage';

const STORAGE_KEY = 'mapera.nav.v1';

export type PlusStyle = 'gold' | 'navy';
export type PlusHoldAction =
  | 'discounts'
  | 'hub'
  | 'caps'
  | 'accounts'
  | 'items'
  | 'card'
  | 'none';

export interface NavPreferences {
  plusStyle: PlusStyle;
  plusHoldAction: PlusHoldAction;
}

export interface PlusHoldOption {
  id: PlusHoldAction;
  label: string;
  subtitle: string;
  icon: string;
  routeName: string | null;
}

export const DEFAULT_NAV_PREFERENCES: NavPreferences = {
  plusStyle: 'gold',
  plusHoldAction: 'discounts',
};

export const PLUS_HOLD_OPTIONS: readonly PlusHoldOption[] = [
  {
    id: 'discounts',
    label: 'Fare Discount',
    subtitle: '20% Student, Senior & PWD calculator',
    icon: 'percent',
    routeName: 'discounts',
  },
  {
    id: 'hub',
    label: 'Menu Hub',
    subtitle: 'Open the 12-tile navigation hub',
    icon: 'grid',
    routeName: null,
  },
  {
    id: 'caps',
    label: 'Budget Caps',
    subtitle: 'Edit monthly spending limits',
    icon: 'sliders',
    routeName: 'caps',
  },
  {
    id: 'accounts',
    label: 'Accounts',
    subtitle: 'View wallets, balances & adjust',
    icon: 'wallet',
    routeName: 'accounts',
  },
  {
    id: 'items',
    label: 'Saved Items',
    subtitle: 'Quick-log frequent items',
    icon: 'bookmark',
    routeName: 'items',
  },
  {
    id: 'card',
    label: 'Card Health',
    subtitle: 'Check utilization & due dates',
    icon: 'card',
    routeName: 'card',
  },
  {
    id: 'none',
    label: 'Off',
    subtitle: 'Tap + to log. Hold disabled.',
    icon: 'x',
    routeName: null,
  },
];

const VALID_STYLES = new Set<string>(['gold', 'navy']);
const VALID_HOLD_ACTIONS = new Set<string>(PLUS_HOLD_OPTIONS.map((o) => o.id));

export function plusHoldOptionFor(action: PlusHoldAction): PlusHoldOption {
  return PLUS_HOLD_OPTIONS.find((o) => o.id === action) ?? PLUS_HOLD_OPTIONS[0]!;
}

export function readNavPreferences(): NavPreferences {
  const raw = readStorageItem(STORAGE_KEY);
  if (!raw) return { ...DEFAULT_NAV_PREFERENCES };
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof NavPreferences, unknown>>;
    const plusStyle: PlusStyle =
      typeof parsed.plusStyle === 'string' && VALID_STYLES.has(parsed.plusStyle)
        ? (parsed.plusStyle as PlusStyle)
        : DEFAULT_NAV_PREFERENCES.plusStyle;
    const plusHoldAction: PlusHoldAction =
      typeof parsed.plusHoldAction === 'string' && VALID_HOLD_ACTIONS.has(parsed.plusHoldAction)
        ? (parsed.plusHoldAction as PlusHoldAction)
        : DEFAULT_NAV_PREFERENCES.plusHoldAction;
    return { plusStyle, plusHoldAction };
  } catch {
    return { ...DEFAULT_NAV_PREFERENCES };
  }
}

export function writeNavPreferences(prefs: NavPreferences): void {
  writeStorageItem(STORAGE_KEY, JSON.stringify(prefs));
}
