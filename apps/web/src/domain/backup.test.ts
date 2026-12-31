import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  buildBackupPayload,
  formatCentavosDecimal,
  parseBackupPayload,
  transactionsToCsv,
  type LedgerSnapshot,
} from './backup';

function sampleSnapshot(): LedgerSnapshot {
  return {
    accounts: [
      {
        id: 'acc-cash',
        name: 'Cash',
        type: 'cash',
        starting_balance: 0,
        essence_color: '#1E3A6E',
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      },
      {
        id: 'acc-bank',
        name: 'BPI Savings',
        type: 'bank',
        starting_balance: 500000,
        essence_color: '#0D7A3F',
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      },
    ],
    categories: [
      { id: 'cat-food', name: 'Food', icon: 'utensils', kind: 'expense', sort_order: 0 },
      { id: 'cat-salary', name: 'Salary', icon: 'briefcase', kind: 'income', sort_order: 0 },
    ],
    transactions: [
      {
        id: 'txn-1',
        amount: 12050,
        kind: 'expense',
        account_id: 'acc-cash',
        to_account_id: null,
        category_id: 'cat-food',
        date: '2026-07-15',
        note: 'Lunch, "special"\nrice',
        discount_rule_id: null,
        recurring_id: null,
        saved_item_id: null,
      },
      {
        id: 'txn-2',
        amount: 200000,
        kind: 'transfer',
        account_id: 'acc-cash',
        to_account_id: 'acc-bank',
        category_id: null,
        date: '2026-07-16',
        note: 'Payday sweep',
        discount_rule_id: null,
        recurring_id: null,
        saved_item_id: null,
      },
    ],
    budgets: [{ id: 'bud-1', category_id: 'cat-food', month: '2026-07', cap_amount: 1000000 }],
    goals: [
      {
        id: 'goal-1',
        name: 'Emergency',
        target_amount: 5000000,
        deadline: null,
        account_id: 'acc-bank',
        saved_amount: 200000,
      },
    ],
    recurring: [],
    saved_items: [],
    split_presets: [{ id: 'sp-1', name: '50/30/20', buckets: '[]' }],
    investment_values: [],
    discount_logs: [{ id: 'dl-1', transaction_id: 'txn-1', base_amount: 15000 }],
    sweeps: [{ id: 'sw-1', month: '2026-06', transaction_id: 'txn-2' }],
  };
}

describe('domain/backup', () => {
  it('round-trips a full 11-table snapshot and computes summary counts', () => {
    const payload = buildBackupPayload(sampleSnapshot(), '2026-07-21T08:00:00.000Z');
    expect(payload.format).toBe(BACKUP_FORMAT);
    expect(payload.version).toBe(BACKUP_VERSION);

    const result = parseBackupPayload(JSON.stringify(payload));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload).toEqual(payload);
    expect(result.summary.accounts).toBe(2);
    expect(result.summary.transactions).toBe(2);
    expect(result.summary.sweeps).toBe(1);
  });

  it('rejects non-JSON, wrong format, floats, and broken foreign keys', () => {
    expect(parseBackupPayload('{not-json').ok).toBe(false);
    expect(parseBackupPayload('{"format":"other","version":1}').ok).toBe(false);

    const badFloat = buildBackupPayload(sampleSnapshot(), '2026-07-21T08:00:00.000Z');
    badFloat.tables.transactions[0]!.amount = 120.5;
    expect(parseBackupPayload(JSON.stringify(badFloat)).ok).toBe(false);

    const brokenFk = buildBackupPayload(sampleSnapshot(), '2026-07-21T08:00:00.000Z');
    brokenFk.tables.transactions[0]!.account_id = 'missing-acc';
    const fkResult = parseBackupPayload(JSON.stringify(brokenFk));
    expect(fkResult.ok).toBe(false);
    if (!fkResult.ok) expect(fkResult.error).toContain('missing account');

    const dupSweep = buildBackupPayload(sampleSnapshot(), '2026-07-21T08:00:00.000Z');
    dupSweep.tables.sweeps.push({ id: 'sw-2', month: '2026-06', transaction_id: 'txn-2' });
    expect(parseBackupPayload(JSON.stringify(dupSweep)).ok).toBe(false);
  });

  it('formats centavos strictly via integer arithmetic', () => {
    expect(formatCentavosDecimal(0)).toBe('0.00');
    expect(formatCentavosDecimal(12050)).toBe('120.50');
    expect(formatCentavosDecimal(5)).toBe('0.05');
    expect(formatCentavosDecimal(-305)).toBe('-3.05');
  });

  it('exports RFC-4180 CSV with UTF-8 BOM, resolved names, and exact centavos', () => {
    const snap = sampleSnapshot();
    const csv = transactionsToCsv(snap.transactions, snap.accounts, snap.categories);
    expect(csv.startsWith('\uFEFFdate,kind,amount_php,amount_centavos,account,to_account,category,note')).toBe(true);
    expect(csv).toContain('2026-07-16,transfer,2000.00,200000,Cash,BPI Savings,,Payday sweep,,,');
    expect(csv).toContain('2026-07-15,expense,120.50,12050,Cash,,Food,"Lunch, ""special""\nrice",,,');
  });

  it('round-trips archived accounts and recurring templates referencing them, resolving CSV labels cleanly', () => {
    const snap = sampleSnapshot();
    snap.accounts.push({
      id: 'acc-old',
      name: 'Old E-Wallet',
      type: 'ewallet',
      starting_balance: 0,
      essence_color: '#1E3A6E',
      archived: true,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
    });
    snap.recurring.push({
      id: 'rec-archived',
      template: JSON.stringify({
        amount: 49900,
        kind: 'expense',
        account_id: 'acc-old',
        to_account_id: null,
        category_id: 'cat-food',
        note: 'Legacy Plan',
        total_payments: null,
        interval_months: null,
      }),
      kind: 'subscription',
      frequency: 'monthly',
      next_due: '2026-08-01',
      auto_post: false,
      remaining_payments: null,
    });
    snap.transactions.push({
      id: 'txn-archived-1',
      amount: 49900,
      kind: 'expense',
      account_id: 'acc-old',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-07-17',
      note: 'Legacy Plan',
      discount_rule_id: null,
      recurring_id: 'rec-archived',
      saved_item_id: null,
    });

    const payload = buildBackupPayload(snap, '2026-07-21T08:00:00.000Z');
    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.tables.accounts.find((a) => a.id === 'acc-old')?.archived).toBe(true);
    expect(parsed.payload.tables.recurring).toHaveLength(1);
    expect(parsed.summary.accounts).toBe(3);
    expect(parsed.summary.recurring).toBe(1);

    const csv = transactionsToCsv(
      parsed.payload.tables.transactions,
      parsed.payload.tables.accounts,
      parsed.payload.tables.categories,
    );
    expect(csv).toContain('2026-07-17,expense,499.00,49900,Old E-Wallet,,Food,Legacy Plan,rec-archived,,');
  });

  it('round-trips v3 accounts with non-null sheen_color and reward_config', () => {
    const snap = sampleSnapshot();
    const rewardJson = JSON.stringify({
      preset_id: 'maya-black',
      kind: 'miles',
      unit_label: 'Maya Miles',
      earn_rate_centavos: 4000,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    });
    snap.accounts.push({
      id: 'acc-maya-cc',
      name: 'Maya Black',
      type: 'credit_card',
      starting_balance: 0,
      essence_color: '#1C222D',
      archived: false,
      credit_limit: 10000000,
      statement_day: 15,
      due_day: 5,
      points_rate: 4000,
      sheen_color: '#FFE08A',
      reward_config: rewardJson,
    });

    const payload = buildBackupPayload(snap, '2026-07-21T08:00:00.000Z');
    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const cc = parsed.payload.tables.accounts.find((a) => a.id === 'acc-maya-cc');
    expect(cc?.sheen_color).toBe('#FFE08A');
    expect(cc?.reward_config).toBe(rewardJson);
  });

  it('restores legacy pre-v3 backups missing sheen_color and reward_config keys with null defaults', () => {
    const legacyPayload = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      schemaVersion: 1,
      exportedAt: '2026-06-01T00:00:00.000Z',
      tables: {
        accounts: [
          {
            id: 'acc-legacy',
            name: 'BPI Blue',
            type: 'credit_card',
            starting_balance: -150000,
            essence_color: '#1E3A6E',
            archived: false,
            credit_limit: 5000000,
            statement_day: 20,
            due_day: 10,
            points_rate: 3500,
          },
        ],
        categories: [],
        transactions: [],
        budgets: [],
        goals: [],
        recurring: [],
        saved_items: [],
        split_presets: [],
        investment_values: [],
        discount_logs: [],
        sweeps: [],
      },
    };

    const parsed = parseBackupPayload(JSON.stringify(legacyPayload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.tables.accounts[0]).toMatchObject({
      id: 'acc-legacy',
      points_rate: 3500,
      sheen_color: null,
      reward_config: null,
    });
  });

  it('rejects backups with non-string/non-null sheen_color or reward_config', () => {
    const base = buildBackupPayload(sampleSnapshot(), '2026-07-21T08:00:00.000Z');

    for (const badValue of [123, true, { hex: '#FFFFFF' }, ['#FFFFFF']]) {
      const badSheen = structuredClone(base) as unknown as {
        tables: { accounts: Record<string, unknown>[] };
      };
      badSheen.tables.accounts[0]!.sheen_color = badValue;
      const resSheen = parseBackupPayload(JSON.stringify(badSheen));
      expect(resSheen.ok).toBe(false);
      if (!resSheen.ok) expect(resSheen.error).toBe('Invalid account record in backup.');

      const badReward = structuredClone(base) as unknown as {
        tables: { accounts: Record<string, unknown>[] };
      };
      badReward.tables.accounts[0]!.reward_config = badValue;
      const resReward = parseBackupPayload(JSON.stringify(badReward));
      expect(resReward.ok).toBe(false);
      if (!resReward.ok) expect(resReward.error).toBe('Invalid account record in backup.');
    }
  });
});
