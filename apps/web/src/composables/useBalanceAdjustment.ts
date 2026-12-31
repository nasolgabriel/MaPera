import { ref } from 'vue';
import type { Account, AdjustmentReason } from '../db/repositories/types';
import { useLedgerStore } from '../stores/ledger';

export interface BalanceAdjustmentPayload {
  accountId: string;
  actualBalance: number;
  date: string;
  reason: AdjustmentReason;
  note: string | null;
}

export function useBalanceAdjustment() {
  const store = useLedgerStore();
  const adjusting = ref<Account | null>(null);
  const busy = ref(false);
  const error = ref<string | null>(null);

  function open(account: Account): void {
    error.value = null;
    adjusting.value = account;
  }

  function close(): void {
    adjusting.value = null;
  }

  async function confirm(payload: BalanceAdjustmentPayload): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = null;
    try {
      await store.addBalanceAdjustment(payload);
      adjusting.value = null;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Unable to save adjustment.';
    } finally {
      busy.value = false;
    }
  }

  async function remove(id: string): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = null;
    try {
      await store.deleteBalanceAdjustment(id);
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Unable to delete adjustment.';
    } finally {
      busy.value = false;
    }
  }

  return {
    adjusting,
    busy,
    error,
    open,
    close,
    confirm,
    remove,
  };
}
