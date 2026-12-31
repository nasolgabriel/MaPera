import type { ComputedRef } from 'vue';
import { getDb } from '../../db';
import { runInTransaction, type SqlDriver } from '../../db/driver';
import { createAccountsRepo, DUPLICATE_ACCOUNT_ERROR, normalizeAccountName } from '../../db/repositories/accountsRepo';
import { createBalanceAdjustmentsRepo } from '../../db/repositories/balanceAdjustmentsRepo';
import { createBudgetsRepo } from '../../db/repositories/budgetsRepo';
import { createCategoriesRepo } from '../../db/repositories/categoriesRepo';
import { createDiscountLogsRepo } from '../../db/repositories/discountLogsRepo';
import { createGoalsRepo } from '../../db/repositories/goalsRepo';
import { createInvestmentValuesRepo } from '../../db/repositories/investmentValuesRepo';
import { createRecurringRepo } from '../../db/repositories/recurringRepo';
import { createSavedItemsRepo } from '../../db/repositories/savedItemsRepo';
import { createSplitPresetsRepo } from '../../db/repositories/splitPresetsRepo';
import { createSweepsRepo } from '../../db/repositories/sweepsRepo';
import { createTransactionsRepo } from '../../db/repositories/transactionsRepo';
import type {
  Account,
  BalanceAdjustment,
  Budget,
  DiscountLog,
  Goal,
  InvestmentValue,
  Recurring,
  SavedItem,
  SplitPreset,
  Sweep,
  Transaction,
} from '../../db/repositories/types';
import type { BackupPayload, LedgerSnapshot } from '../../domain/backup';
import { monthOf } from '../../domain/dates';
import { parseRecurringTemplate } from '../../domain/dues';
import type { SweepOffer } from '../../domain/gamification';
import { touchSavedItem } from '../../domain/savedItems';
import { allocateSplit, type SplitBucket } from '../../domain/split';
import { accountBalance } from '../../domain/stats';
import {
  advanceRecurring,
  dedupeByKeyKeepLast,
  hasMissingOrArchivedAccount,
  insertBalanceAdjustmentSorted,
  insertTransactionSorted,
  loanExhausted,
  sortAccounts,
  sortGoals,
  sortInvestmentValues,
  sortRecurring,
  sortSavedItems,
  sortSweeps,
  type CapUpdate,
  type LedgerState,
  type NewBalanceAdjustment,
  type NewTransaction,
} from './helpers';

const MAX_DELETED_EXTRAS = 16;

export function createLedgerMutations(
  state: LedgerState,
  underBudgetSweep: ComputedRef<SweepOffer | null>,
) {
  const {
    accounts,
    categories,
    transactions,
    presets,
    goals,
    recurring,
    investmentValues,
    savedItems,
    discountLogs,
    sweeps,
    balanceAdjustments,
    allBudgets,
    today,
    month,
    loaded,
    liveMonth,
    accountsByIdMap,
  } = state;

  let inFlight: Promise<void> | null = null;
  const deletedExtras = new Map<string, { sweep: Sweep | null; discountLog: DiscountLog | null }>();

  function load(): Promise<void> {
    inFlight ??= runLoad().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function ensureLoaded(): Promise<void> {
    if (!loaded.value) await load();
  }

  async function runLoad(): Promise<void> {
    const db = await getDb();
    const [accs, cats, allBuds, pre, gls, rec, inv, items, dLogs, swps, adjs, txns] = await Promise.all([
      createAccountsRepo(db).list(),
      createCategoriesRepo(db).list(),
      createBudgetsRepo(db).list(),
      createSplitPresetsRepo(db).list(),
      createGoalsRepo(db).list(),
      createRecurringRepo(db).list(),
      createInvestmentValuesRepo(db).list(),
      createSavedItemsRepo(db).list(),
      createDiscountLogsRepo(db).list(),
      createSweepsRepo(db).list(),
      createBalanceAdjustmentsRepo(db).list(),
      createTransactionsRepo(db).list(),
    ]);
    accounts.value = accs;
    categories.value = cats;
    allBudgets.value = allBuds;
    presets.value = pre;
    goals.value = gls;
    recurring.value = rec;
    investmentValues.value = inv;
    savedItems.value = items;
    discountLogs.value = dLogs;
    sweeps.value = swps;
    balanceAdjustments.value = adjs;
    transactions.value = txns;
    deletedExtras.clear();
    await runRecurring(today.value, { db, accounts: accs, recurring: rec });
    loaded.value = true;
  }

  async function refreshTransactions(db: SqlDriver): Promise<void> {
    transactions.value = await createTransactionsRepo(db).list();
  }

  async function resolveSavedItem(
    db: SqlDriver,
    savedItemId: string | null,
  ): Promise<SavedItem | null> {
    if (savedItemId === null) return null;
    if (loaded.value) return savedItems.value.find((i) => i.id === savedItemId) ?? null;
    return createSavedItemsRepo(db).getById(savedItemId);
  }

  async function addTransaction(input: NewTransaction): Promise<Transaction> {
    const db = await getDb();
    const { recurring_id = null, saved_item_id = null, discount_rule_id = null, ...fields } = input;
    const matchedItem = await resolveSavedItem(db, saved_item_id);
    const txn: Transaction = {
      id: crypto.randomUUID(),
      discount_rule_id,
      recurring_id,
      saved_item_id: matchedItem?.id ?? null,
      ...fields,
    };
    const transactionsRepo = createTransactionsRepo(db);

    if (matchedItem !== null) {
      const savedItemsRepo = createSavedItemsRepo(db);
      const updatedItem = touchSavedItem(matchedItem, txn.amount, txn.date);
      await runInTransaction(db, async () => {
        await transactionsRepo.create(txn);
        await savedItemsRepo.update(updatedItem);
      });
      transactions.value = insertTransactionSorted(transactions.value, txn);
      savedItems.value = sortSavedItems(
        savedItems.value.some((i) => i.id === updatedItem.id)
          ? savedItems.value.map((i) => (i.id === updatedItem.id ? updatedItem : i))
          : [...savedItems.value, updatedItem],
      );
      return txn;
    }

    await transactionsRepo.create(txn);
    transactions.value = insertTransactionSorted(transactions.value, txn);
    return txn;
  }

  async function updateTransaction(txn: Transaction): Promise<void> {
    const db = await getDb();
    const existing = transactions.value.find((t) => t.id === txn.id) ?? null;
    await createTransactionsRepo(db).update(txn);
    if (existing !== null && existing.date === txn.date) {
      transactions.value = transactions.value.map((t) => (t.id === txn.id ? txn : t));
    } else {
      await refreshTransactions(db);
    }
  }

  async function deleteTransaction(id: string): Promise<void> {
    const db = await getDb();
    const sweepsRepo = createSweepsRepo(db);
    const discountLogsRepo = createDiscountLogsRepo(db);
    const transactionsRepo = createTransactionsRepo(db);
    const matchedSweep = sweeps.value.find((s) => s.transaction_id === id) ?? null;
    const matchedDiscount = discountLogs.value.find((d) => d.transaction_id === id) ?? null;

    await runInTransaction(db, async () => {
      await sweepsRepo.removeByTransactionId(id);
      await discountLogsRepo.removeByTransactionId(id);
      await transactionsRepo.remove(id);
    });

    if (matchedSweep !== null || matchedDiscount !== null) {
      if (deletedExtras.size >= MAX_DELETED_EXTRAS) {
        const oldestKey = deletedExtras.keys().next().value;
        if (oldestKey !== undefined) deletedExtras.delete(oldestKey);
      }
      deletedExtras.set(id, { sweep: matchedSweep, discountLog: matchedDiscount });
    }
    if (matchedSweep !== null) {
      sweeps.value = sweeps.value.filter((s) => s.transaction_id !== id);
    }
    if (matchedDiscount !== null) {
      discountLogs.value = discountLogs.value.filter((d) => d.transaction_id !== id);
    }
    transactions.value = transactions.value.filter((t) => t.id !== id);
  }

  async function restoreTransaction(txn: Transaction): Promise<void> {
    const db = await getDb();
    const transactionsRepo = createTransactionsRepo(db);
    const sweepsRepo = createSweepsRepo(db);
    const discountLogsRepo = createDiscountLogsRepo(db);
    const extras = deletedExtras.get(txn.id) ?? null;
    deletedExtras.delete(txn.id);
    const restoreSweep =
      extras?.sweep !== null &&
      extras?.sweep !== undefined &&
      !sweeps.value.some((s) => s.month === extras.sweep!.month)
        ? extras.sweep
        : null;
    const restoreDiscount = extras?.discountLog ?? null;

    const matchedItem = await resolveSavedItem(db, txn.saved_item_id);
    const validSavedItemId = matchedItem?.id ?? null;
    const toRestore =
      validSavedItemId === txn.saved_item_id ? txn : { ...txn, saved_item_id: validSavedItemId };

    await runInTransaction(db, async () => {
      await transactionsRepo.create(toRestore);
      if (restoreSweep !== null) await sweepsRepo.create(restoreSweep);
      if (restoreDiscount !== null) await discountLogsRepo.create(restoreDiscount);
    });

    transactions.value = insertTransactionSorted(transactions.value, toRestore);
    if (restoreSweep !== null) sweeps.value = sortSweeps([...sweeps.value, restoreSweep]);
    if (restoreDiscount !== null) discountLogs.value = [...discountLogs.value, restoreDiscount];
  }

  async function setMonth(next: string): Promise<void> {
    month.value = next;
  }

  async function setCapsBatch(
    updates: ReadonlyArray<CapUpdate>,
    capMonth = month.value,
  ): Promise<void> {
    if (updates.length === 0) return;
    const db = await getDb();
    const repo = createBudgetsRepo(db);
    const baseBudgets = loaded.value ? allBudgets.value : await repo.list();
    const otherMonths = baseBudgets.filter((b) => b.month !== capMonth);
    const monthByCat = new Map<string, Budget>();
    for (const b of baseBudgets) {
      if (b.month === capMonth) monthByCat.set(b.category_id, b);
    }

    const deduped = dedupeByKeyKeepLast(updates, (u) => u.categoryId);
    let mutated = false;

    await runInTransaction(db, async () => {
      for (const { categoryId, capCentavos } of deduped) {
        const existing = monthByCat.get(categoryId) ?? null;
        if (capCentavos <= 0) {
          if (existing !== null) {
            await repo.remove(existing.id);
            monthByCat.delete(categoryId);
            mutated = true;
          }
        } else if (existing !== null) {
          if (existing.cap_amount !== capCentavos) {
            const updated: Budget = { ...existing, cap_amount: capCentavos };
            await repo.update(updated);
            monthByCat.set(categoryId, updated);
            mutated = true;
          }
        } else {
          const created: Budget = {
            id: crypto.randomUUID(),
            category_id: categoryId,
            month: capMonth,
            cap_amount: capCentavos,
          };
          await repo.create(created);
          monthByCat.set(categoryId, created);
          mutated = true;
        }
      }
    });

    if (mutated || !loaded.value) {
      allBudgets.value = [...otherMonths, ...monthByCat.values()];
    }
  }

  async function setCap(
    categoryId: string,
    capCentavos: number,
    capMonth = month.value,
  ): Promise<void> {
    await setCapsBatch([{ categoryId, capCentavos }], capMonth);
  }

  async function applySplit(incomeTxn: Transaction, buckets: SplitBucket[]): Promise<void> {
    const result = allocateSplit(incomeTxn.amount, buckets);
    if (result.overAllocated) return;
    const db = await getDb();
    const budgetsRepo = createBudgetsRepo(db);
    const transactionsRepo = createTransactionsRepo(db);
    const incomeMonth = monthOf(incomeTxn.date);

    const baseBudgets = loaded.value ? allBudgets.value : await budgetsRepo.list();
    const otherMonths = baseBudgets.filter((b) => b.month !== incomeMonth);
    const monthByCat = new Map<string, Budget>();
    for (const b of baseBudgets) {
      if (b.month === incomeMonth) monthByCat.set(b.category_id, b);
    }

    let touchedBudgets = false;
    const createdTransfers: Transaction[] = [];

    await runInTransaction(db, async () => {
      for (const { bucket, amount } of result.allocations) {
        if (bucket.target.type === 'budget') {
          const existing = monthByCat.get(bucket.target.category_id) ?? null;
          if (amount <= 0) {
            if (existing !== null) {
              await budgetsRepo.remove(existing.id);
              monthByCat.delete(bucket.target.category_id);
              touchedBudgets = true;
            }
          } else if (existing !== null) {
            const updated: Budget = { ...existing, cap_amount: amount };
            await budgetsRepo.update(updated);
            monthByCat.set(bucket.target.category_id, updated);
            touchedBudgets = true;
          } else {
            const created: Budget = {
              id: crypto.randomUUID(),
              category_id: bucket.target.category_id,
              month: incomeMonth,
              cap_amount: amount,
            };
            await budgetsRepo.create(created);
            monthByCat.set(bucket.target.category_id, created);
            touchedBudgets = true;
          }
        } else if (amount > 0 && bucket.target.account_id !== incomeTxn.account_id) {
          const transfer: Transaction = {
            id: crypto.randomUUID(),
            amount,
            kind: 'transfer',
            account_id: incomeTxn.account_id,
            to_account_id: bucket.target.account_id,
            category_id: null,
            date: incomeTxn.date,
            note: null,
            discount_rule_id: null,
            recurring_id: null,
            saved_item_id: null,
          };
          await transactionsRepo.create(transfer);
          createdTransfers.push(transfer);
        }
      }
    });

    if (touchedBudgets) allBudgets.value = [...otherMonths, ...monthByCat.values()];
    if (createdTransfers.length > 0) {
      let nextTxns = transactions.value;
      for (const transfer of createdTransfers) nextTxns = insertTransactionSorted(nextTxns, transfer);
      transactions.value = nextTxns;
    }
  }

  async function addToGoal(
    goalId: string,
    sourceAccountId: string,
    amountCentavos: number,
  ): Promise<void> {
    const goal = goals.value.find((g) => g.id === goalId);
    if (!goal || goal.account_id === null || amountCentavos <= 0) return;
    const linkedAccountId = goal.account_id;
    const db = await getDb();
    const goalsRepo = createGoalsRepo(db);
    const transactionsRepo = createTransactionsRepo(db);
    const updatedGoal: Goal = { ...goal, saved_amount: goal.saved_amount + amountCentavos };
    const transfer: Transaction | null =
      sourceAccountId !== linkedAccountId
        ? {
            id: crypto.randomUUID(),
            amount: amountCentavos,
            kind: 'transfer',
            account_id: sourceAccountId,
            to_account_id: linkedAccountId,
            category_id: null,
            date: today.value,
            note: `Goal: ${goal.name}`,
            discount_rule_id: null,
            recurring_id: null,
            saved_item_id: null,
          }
        : null;

    await runInTransaction(db, async () => {
      if (transfer !== null) await transactionsRepo.create(transfer);
      await goalsRepo.update(updatedGoal);
    });

    if (transfer !== null) transactions.value = insertTransactionSorted(transactions.value, transfer);
    goals.value = sortGoals(goals.value.map((g) => (g.id === updatedGoal.id ? updatedGoal : g)));
  }

  async function saveGoal(goal: Goal): Promise<void> {
    const db = await getDb();
    const repo = createGoalsRepo(db);
    const exists = loaded.value
      ? goals.value.some((g) => g.id === goal.id)
      : (await repo.getById(goal.id)) !== null;
    if (exists) await repo.update(goal);
    else await repo.create(goal);
    goals.value = sortGoals(
      exists ? goals.value.map((g) => (g.id === goal.id ? goal : g)) : [...goals.value, goal],
    );
  }

  async function deleteGoal(id: string): Promise<void> {
    const db = await getDb();
    await createGoalsRepo(db).remove(id);
    goals.value = goals.value.filter((g) => g.id !== id);
  }

  async function logInvestmentValue(
    accountId: string,
    valueCentavos: number,
    valueMonth = liveMonth.value,
  ): Promise<void> {
    const db = await getDb();
    const repo = createInvestmentValuesRepo(db);
    const existing = loaded.value
      ? investmentValues.value.find((v) => v.account_id === accountId && v.month === valueMonth) ??
        null
      : await repo.getByAccountAndMonth(accountId, valueMonth);

    if (existing !== null) {
      const updated: InvestmentValue = { ...existing, value: valueCentavos };
      await repo.update(updated);
      investmentValues.value = sortInvestmentValues(
        investmentValues.value.map((v) => (v.id === updated.id ? updated : v)),
      );
    } else {
      const created: InvestmentValue = {
        id: crypto.randomUUID(),
        account_id: accountId,
        month: valueMonth,
        value: valueCentavos,
      };
      await repo.create(created);
      investmentValues.value = sortInvestmentValues([...investmentValues.value, created]);
    }
  }

  async function logDiscountedFare(input: {
    ruleId: string;
    baseCentavos: number;
    discountedCentavos: number;
    accountId: string;
    categoryId: string | null;
    date?: string;
    note?: string | null;
  }): Promise<Transaction> {
    const db = await getDb();
    const transactionsRepo = createTransactionsRepo(db);
    const discountLogsRepo = createDiscountLogsRepo(db);
    const txn: Transaction = {
      id: crypto.randomUUID(),
      amount: input.discountedCentavos,
      kind: 'expense',
      account_id: input.accountId,
      to_account_id: null,
      category_id: input.categoryId,
      date: input.date ?? today.value,
      note: input.note ?? null,
      discount_rule_id: input.ruleId,
      recurring_id: null,
      saved_item_id: null,
    };
    const log: DiscountLog = {
      id: crypto.randomUUID(),
      transaction_id: txn.id,
      base_amount: input.baseCentavos,
    };

    await runInTransaction(db, async () => {
      await transactionsRepo.create(txn);
      await discountLogsRepo.create(log);
    });

    transactions.value = insertTransactionSorted(transactions.value, txn);
    discountLogs.value = [...discountLogs.value, log];
    return txn;
  }

  async function sweepUnderBudget(
    sourceAccountId: string,
    destinationAccountId: string,
  ): Promise<void> {
    const offer = underBudgetSweep.value;
    if (offer === null || sourceAccountId === destinationAccountId) return;
    const db = await getDb();
    const transactionsRepo = createTransactionsRepo(db);
    const sweepsRepo = createSweepsRepo(db);
    const txn: Transaction = {
      id: crypto.randomUUID(),
      amount: offer.leftover,
      kind: 'transfer',
      account_id: sourceAccountId,
      to_account_id: destinationAccountId,
      category_id: null,
      date: today.value,
      note: `Under-budget sweep · ${offer.month}`,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    };
    const sweep: Sweep = {
      id: crypto.randomUUID(),
      month: offer.month,
      transaction_id: txn.id,
    };

    await runInTransaction(db, async () => {
      await transactionsRepo.create(txn);
      await sweepsRepo.create(sweep);
    });

    transactions.value = insertTransactionSorted(transactions.value, txn);
    sweeps.value = sortSweeps([...sweeps.value, sweep]);
  }

  async function saveAccountsBatch(
    toSave: ReadonlyArray<Account>,
    toArchiveIds: ReadonlyArray<string> = [],
  ): Promise<void> {
    if (toSave.length === 0 && toArchiveIds.length === 0) return;
    const db = await getDb();
    const repo = createAccountsRepo(db);
    const currentAccounts = loaded.value ? accounts.value : await repo.list();
    const existingById = new Map(currentAccounts.map((a) => [a.id, a]));
    const nextById = new Map(existingById);

    const dedupedSave = dedupeByKeyKeepLast(toSave, (a) => a.id);
    const saveIds = new Set(dedupedSave.map((a) => a.id));
    let archivedAnActiveAccount = false;

    for (const acct of dedupedSave) {
      const prev = existingById.get(acct.id);
      if (acct.archived && prev && !prev.archived) archivedAnActiveAccount = true;
      nextById.set(acct.id, acct);
    }

    const archiveTargets: Account[] = [];
    for (const id of new Set(toArchiveIds)) {
      if (saveIds.has(id)) continue;
      const prev = nextById.get(id);
      if (prev && !prev.archived) {
        const archivedAcct: Account = { ...prev, archived: true };
        nextById.set(id, archivedAcct);
        archiveTargets.push(archivedAcct);
        archivedAnActiveAccount = true;
      }
    }

    if (dedupedSave.length === 0 && archiveTargets.length === 0) return;

    let activeCount = 0;
    const activeNames = new Set<string>();
    for (const acct of nextById.values()) {
      if (acct.archived) continue;
      activeCount += 1;
      const normalized = normalizeAccountName(acct.name);
      if (normalized !== '') {
        if (activeNames.has(normalized)) throw new Error(DUPLICATE_ACCOUNT_ERROR);
        activeNames.add(normalized);
      }
    }

    if (archivedAnActiveAccount && activeCount < 1) {
      throw new Error('Cannot archive the last active account.');
    }

    await runInTransaction(db, async () => {
      for (const archivedAcct of archiveTargets) {
        await repo.update(archivedAcct, { skipUniqueCheck: true });
      }
      for (const acct of dedupedSave) {
        if (existingById.has(acct.id)) {
          await repo.update(acct, { skipUniqueCheck: true });
        } else {
          await repo.create(acct, { skipUniqueCheck: true });
        }
      }
    });

    accounts.value = sortAccounts([...nextById.values()]);
  }

  async function saveAccount(account: Account): Promise<void> {
    await saveAccountsBatch([account], []);
  }

  async function archiveAccount(id: string): Promise<void> {
    const target = accounts.value.find((a) => a.id === id);
    if (loaded.value && (!target || target.archived)) return;
    await saveAccountsBatch([], [id]);
  }
  async function saveSavedItem(item: SavedItem): Promise<void> {
    const db = await getDb();
    const repo = createSavedItemsRepo(db);
    const exists = loaded.value
      ? savedItems.value.some((i) => i.id === item.id)
      : (await repo.getById(item.id)) !== null;
    if (exists) await repo.update(item);
    else await repo.create(item);
    savedItems.value = sortSavedItems(
      exists
        ? savedItems.value.map((i) => (i.id === item.id ? item : i))
        : [...savedItems.value, item],
    );
  }

  async function deleteSavedItem(id: string): Promise<void> {
    const db = await getDb();
    const repo = createSavedItemsRepo(db);
    const transactionsRepo = createTransactionsRepo(db);
    const touchedTxns = transactions.value.some((t) => t.saved_item_id === id);
    await runInTransaction(db, async () => {
      await transactionsRepo.clearSavedItemId(id);
      await repo.remove(id);
    });
    savedItems.value = savedItems.value.filter((i) => i.id !== id);
    if (touchedTxns) {
      transactions.value = transactions.value.map((t) =>
        t.saved_item_id === id ? { ...t, saved_item_id: null } : t,
      );
    }
  }

  async function recordSavedItemUse(id: string, priceCentavos: number, atISO: string): Promise<void> {
    const db = await getDb();
    const repo = createSavedItemsRepo(db);
    const item = loaded.value
      ? savedItems.value.find((i) => i.id === id) ?? null
      : await repo.getById(id);
    if (item === null) return;
    const updated = touchSavedItem(item, priceCentavos, atISO);
    await repo.update(updated);
    savedItems.value = sortSavedItems(
      savedItems.value.map((i) => (i.id === updated.id ? updated : i)),
    );
  }

  async function savePreset(name: string, buckets: SplitBucket[]): Promise<void> {
    const db = await getDb();
    const repo = createSplitPresetsRepo(db);
    const preset: SplitPreset = {
      id: crypto.randomUUID(),
      name,
      buckets: JSON.stringify(buckets),
    };
    await repo.create(preset);
    presets.value = [...presets.value, preset];
  }

  async function deletePreset(id: string): Promise<void> {
    const db = await getDb();
    await createSplitPresetsRepo(db).remove(id);
    presets.value = presets.value.filter((p) => p.id !== id);
  }

  async function runRecurring(
    asOf = today.value,
    preloaded?: { db: SqlDriver; accounts: Account[]; recurring: Recurring[] },
  ): Promise<void> {
    const db = preloaded?.db ?? (await getDb());
    const repo = createRecurringRepo(db);
    const transactionsRepo = createTransactionsRepo(db);
    const [currentAccounts, currentRecurring] = preloaded
      ? [preloaded.accounts, preloaded.recurring]
      : await Promise.all([createAccountsRepo(db).list(), repo.list()]);
    const byId = new Map(currentAccounts.map((a) => [a.id, a]));

    const postedTxns: Transaction[] = [];
    const updatedRecurringMap = new Map<string, Recurring>();

    for (const r of currentRecurring) {
      if (!r.auto_post) continue;
      const tmpl = parseRecurringTemplate(r.template);
      if (tmpl === null) continue;
      if (hasMissingOrArchivedAccount(tmpl, byId)) continue;
      let current = r;
      let advanced = false;
      while (current.next_due <= asOf && !loanExhausted(current)) {
        postedTxns.push({
          id: crypto.randomUUID(),
          amount: tmpl.amount,
          kind: tmpl.kind,
          account_id: tmpl.account_id,
          to_account_id: tmpl.to_account_id,
          category_id: tmpl.category_id,
          date: current.next_due,
          note: tmpl.note,
          discount_rule_id: null,
          recurring_id: current.id,
          saved_item_id: null,
        });
        current = advanceRecurring(current, tmpl);
        advanced = true;
      }
      if (advanced) updatedRecurringMap.set(current.id, current);
    }

    if (postedTxns.length === 0) {
      recurring.value = currentRecurring;
      return;
    }

    await runInTransaction(db, async () => {
      for (const txn of postedTxns) await transactionsRepo.create(txn);
      for (const updated of updatedRecurringMap.values()) await repo.update(updated);
    });

    recurring.value = sortRecurring(
      currentRecurring.map((r) => updatedRecurringMap.get(r.id) ?? r),
    );
    let nextTxns = transactions.value;
    for (const txn of postedTxns) nextTxns = insertTransactionSorted(nextTxns, txn);
    transactions.value = nextTxns;
  }

  async function logDue(recurringId: string): Promise<void> {
    const db = await getDb();
    const repo = createRecurringRepo(db);
    const r = loaded.value
      ? recurring.value.find((item) => item.id === recurringId) ?? null
      : await repo.getById(recurringId);
    if (r === null) return;
    const tmpl = parseRecurringTemplate(r.template);
    if (tmpl === null) return;

    const byId = loaded.value
      ? accountsByIdMap.value
      : new Map((await createAccountsRepo(db).list()).map((a) => [a.id, a]));
    if (hasMissingOrArchivedAccount(tmpl, byId)) return;

    const transactionsRepo = createTransactionsRepo(db);
    const txn: Transaction = {
      id: crypto.randomUUID(),
      amount: tmpl.amount,
      kind: tmpl.kind,
      account_id: tmpl.account_id,
      to_account_id: tmpl.to_account_id,
      category_id: tmpl.category_id,
      date: r.next_due,
      note: tmpl.note,
      discount_rule_id: null,
      recurring_id: r.id,
      saved_item_id: null,
    };
    const nextRec = advanceRecurring(r, tmpl);

    await runInTransaction(db, async () => {
      await transactionsRepo.create(txn);
      await repo.update(nextRec);
    });

    transactions.value = insertTransactionSorted(transactions.value, txn);
    recurring.value = sortRecurring(
      recurring.value.map((item) => (item.id === nextRec.id ? nextRec : item)),
    );
  }

  async function addBalanceAdjustment(input: NewBalanceAdjustment): Promise<BalanceAdjustment> {
    const db = await getDb();
    const acc = loaded.value
      ? accountsByIdMap.value.get(input.accountId) ?? null
      : await createAccountsRepo(db).getById(input.accountId);
    if (!acc) throw new Error('Account not found.');

    const currentTxns = loaded.value ? transactions.value : await createTransactionsRepo(db).list();
    const currentAdjs = loaded.value
      ? balanceAdjustments.value
      : await createBalanceAdjustmentsRepo(db).list();
    const previousBalance = accountBalance(acc, currentTxns, currentAdjs);
    const delta = input.actualBalance - previousBalance;
    const entry: BalanceAdjustment = {
      id: crypto.randomUUID(),
      account_id: input.accountId,
      date: input.date,
      previous_balance: previousBalance,
      actual_balance: input.actualBalance,
      delta,
      reason: input.reason,
      note: input.note?.trim() || null,
    };

    await createBalanceAdjustmentsRepo(db).create(entry);
    balanceAdjustments.value = insertBalanceAdjustmentSorted(balanceAdjustments.value, entry);
    return entry;
  }

  async function deleteBalanceAdjustment(id: string): Promise<void> {
    const db = await getDb();
    await createBalanceAdjustmentsRepo(db).remove(id);
    balanceAdjustments.value = balanceAdjustments.value.filter((a) => a.id !== id);
  }

  async function exportBackupJson(exportedAt = new Date().toISOString()): Promise<string> {
    await ensureLoaded();
    const { buildBackupPayload } = await import('../../domain/backup');
    const snapshot: LedgerSnapshot = {
      accounts: accounts.value,
      categories: categories.value,
      transactions: transactions.value,
      budgets: allBudgets.value,
      goals: goals.value,
      recurring: recurring.value,
      saved_items: savedItems.value,
      split_presets: presets.value,
      investment_values: investmentValues.value,
      discount_logs: discountLogs.value,
      sweeps: sweeps.value,
      balance_adjustments: balanceAdjustments.value,
    };
    return JSON.stringify(buildBackupPayload(snapshot, exportedAt), null, 2);
  }

  async function exportTransactionsCsv(): Promise<string> {
    await ensureLoaded();
    const { transactionsToCsv } = await import('../../domain/backup');
    return transactionsToCsv(transactions.value, accounts.value, categories.value);
  }

  async function restoreBackup(payload: BackupPayload): Promise<void> {
    const db = await getDb();
    const t = payload.tables;
    const dedupedBudgets = dedupeByKeyKeepLast(
      t.budgets,
      (b) => `${b.category_id}\0${b.month}`,
    );
    const dedupedInvestments = dedupeByKeyKeepLast(
      t.investment_values,
      (v) => `${v.account_id}\0${v.month}`,
    );

    const insertAll = async <T>(rows: T[], write: (row: T) => Promise<void>): Promise<void> => {
      for (const row of rows) await write(row);
    };

    await runInTransaction(db, async () => {
      const clearOrder = [
        'balance_adjustments',
        'sweeps',
        'discount_logs',
        'investment_values',
        'transactions',
        'budgets',
        'goals',
        'recurring',
        'saved_items',
        'split_presets',
        'categories',
        'accounts',
      ] as const;
      for (const table of clearOrder) {
        await db.run(`DELETE FROM ${table}`);
      }

      const accountsRepo = createAccountsRepo(db);
      await insertAll(t.accounts, (row) => accountsRepo.create(row, { skipUniqueCheck: true }));
      await insertAll(t.categories, createCategoriesRepo(db).create);
      await insertAll(t.split_presets, createSplitPresetsRepo(db).create);
      await insertAll(t.saved_items, createSavedItemsRepo(db).create);
      await insertAll(t.recurring, createRecurringRepo(db).create);
      await insertAll(t.goals, createGoalsRepo(db).create);
      await insertAll(dedupedBudgets, createBudgetsRepo(db).create);
      await insertAll(t.transactions, createTransactionsRepo(db).create);
      await insertAll(dedupedInvestments, createInvestmentValuesRepo(db).create);
      await insertAll(t.discount_logs, createDiscountLogsRepo(db).create);
      await insertAll(t.sweeps, createSweepsRepo(db).create);
      await insertAll(t.balance_adjustments ?? [], createBalanceAdjustmentsRepo(db).create);
    });

    await load();
  }

  return {
    load,
    ensureLoaded,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    restoreTransaction,
    setMonth,
    setCap,
    setCapsBatch,
    applySplit,
    savePreset,
    deletePreset,
    addToGoal,
    saveGoal,
    deleteGoal,
    logInvestmentValue,
    addBalanceAdjustment,
    deleteBalanceAdjustment,
    runRecurring,
    logDue,
    saveSavedItem,
    deleteSavedItem,
    recordSavedItemUse,
    logDiscountedFare,
    sweepUnderBudget,
    saveAccount,
    saveAccountsBatch,
    archiveAccount,
    exportBackupJson,
    exportTransactionsCsv,
    restoreBackup,
  };
}