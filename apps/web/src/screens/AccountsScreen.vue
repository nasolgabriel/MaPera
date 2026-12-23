<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { useThemeStore } from '../stores/theme';
import BackButton from '../components/BackButton.vue';
import AccountEditorSheet from '../components/AccountEditorSheet.vue';
import { essenceFor, essenceInk, essenceShades, essenceVars } from '../theme/essence';
import type { Account } from '../db/repositories/types';

const store = useLedgerStore();
const theme = useThemeStore();

const editing = ref<Account | 'new' | null>(null);
const saving = ref(false);
const sheetError = ref<string | null>(null);

const TYPE_LABEL: Record<Account['type'], string> = {
  cash: 'Cash',
  ewallet: 'E-wallet',
  bank: 'Bank',
  investment: 'Investment',
  credit_card: 'Credit card',
};

const rows = computed(() => store.accounts.filter((a) => !a.archived));

function peso(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const pesos = Math.abs(centavos) / 100;
  return `${sign}₱ ${pesos.toLocaleString('en-PH', {
    minimumFractionDigits: pesos % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function balanceText(account: Account): string {
  return peso(store.accountBalances.get(account.id) ?? 0);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();
}

function openEditor(target: Account | 'new'): void {
  sheetError.value = null;
  editing.value = target;
}

function closeEditor(): void {
  sheetError.value = null;
  editing.value = null;
}

async function onSave(account: Account): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  sheetError.value = null;
  try {
    await store.saveAccount(account);
    editing.value = null;
  } catch (err) {
    sheetError.value = err instanceof Error ? err.message : 'Unable to save account.';
  } finally {
    saving.value = false;
  }
}

async function onArchive(id: string): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  sheetError.value = null;
  try {
    await store.archiveAccount(id);
    editing.value = null;
  } catch (err) {
    sheetError.value = err instanceof Error ? err.message : 'Unable to archive account.';
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  if (!store.loaded) await store.load();
});
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/more" label="Back to More" />
      <h1 class="title">Accounts</h1>
    </header>

    <p class="lede">
      Pick one of six account colors. MaPera derives harmonic shades for chips, rows, and growth
      charts.
    </p>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Active accounts ({{ rows.length }})</h2>
      </div>

      <div v-if="rows.length > 0" class="ui-card-flush">
        <ul class="accounts ui-divider-list">
          <li v-for="a in rows" :key="a.id">
            <button type="button" class="acct essence" :style="essenceVars(a.essence_color)" @click="openEditor(a)">
              <span class="lead">
                <span
                  class="acct-avatar"
                  :style="{ color: essenceInk(essenceFor(a.essence_color, theme.resolved)) }"
                  aria-hidden="true"
                >{{ initials(a.name) }}</span>
                <span class="left">
                  <span class="name">{{ a.name }}</span>
                  <span class="meta">{{ TYPE_LABEL[a.type] }}</span>
                </span>
              </span>
              <span class="right">
                <span
                  class="balance amount"
                  :class="{ negative: (store.accountBalances.get(a.id) ?? 0) < 0 }"
                >{{ balanceText(a) }}</span>
                <span class="ladder" aria-hidden="true">
                  <i v-for="(shade, i) in essenceShades(a.essence_color)" :key="i" :style="{ background: shade }"></i>
                </span>
              </span>
            </button>
          </li>
        </ul>
      </div>

      <p v-else class="empty ui-card">No accounts yet. Add the first one below.</p>
    </section>

    <button type="button" class="new-btn" @click="openEditor('new')">New account</button>

    <Transition name="sheet">
      <AccountEditorSheet
        v-if="editing !== null"
        :key="editing === 'new' ? 'new' : editing.id"
        :account="editing === 'new' ? null : editing"
        :busy="saving"
        :error="sheetError"
        @save="onSave"
        @archive="onArchive"
        @clear-error="sheetError = null"
        @close="closeEditor"
      />
    </Transition>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 12px 16px calc(108px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}

.lede {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--color-textDim);
}

.acct {
  width: 100%;
  min-height: 66px;
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--color-text);
  text-align: left;
  transition: opacity var(--dur-press) var(--ease-standard);
}

.acct:active {
  opacity: 0.72;
}

.lead {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.acct-avatar {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--essence);
  font-size: var(--text-xs);
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.left {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.name {
  font-size: var(--text-md);
  font-weight: 700;
}

.meta {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  flex: none;
}

.balance {
  font-size: var(--text-md);
  color: var(--color-text);
}

.balance.negative {
  color: var(--color-danger);
}

.ladder {
  display: flex;
  gap: 3px;
}

.ladder i {
  width: 14px;
  height: 5px;
  border-radius: 3px;
}

.empty {
  margin: 0;
  font-size: var(--text-base);
  color: var(--color-textDim);
}

.new-btn {
  min-height: 48px;
  padding: 0 20px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
</style>
