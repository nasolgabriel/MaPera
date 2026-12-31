<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { useThemeStore } from '../stores/theme';
import { useBalanceAdjustment } from '../composables/useBalanceAdjustment';
import BackButton from '../components/BackButton.vue';
import CloseButton from '../components/CloseButton.vue';
import AccountEditorSheet from '../components/AccountEditorSheet.vue';
import AdjustBalanceSheet from '../components/AdjustBalanceSheet.vue';
import { essenceFor, essenceInk, essenceShades, essenceVars } from '../theme/essence';
import { ACCOUNT_TYPE_LABEL, accountInitials } from '../utils/accountDisplay';
import { formatPesoSpaced } from '../utils/money';
import type { Account } from '../db/repositories/types';

const store = useLedgerStore();
const theme = useThemeStore();
const adjust = useBalanceAdjustment();

const editing = ref<Account | 'new' | null>(null);
const saving = ref(false);
const sheetError = ref<string | null>(null);

const rows = computed(() => store.accounts.filter((a) => !a.archived));

const accountRows = computed(() =>
  rows.value.map((a) => {
    const balance = store.accountBalances.get(a.id) ?? 0;
    return {
      account: a,
      style: essenceVars(a.essence_color),
      avatarColor: essenceInk(essenceFor(a.essence_color, theme.resolved)),
      initials: accountInitials(a.name),
      typeLabel: ACCOUNT_TYPE_LABEL[a.type],
      balanceLabel: formatPesoSpaced(balance),
      negative: balance < 0,
      shades: essenceShades(a.essence_color),
    };
  }),
);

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

onMounted(() => store.ensureLoaded());
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/more" label="Back to More" />
      <h1 class="title">Accounts</h1>
      <CloseButton />
    </header>

    <p class="lede">
      Pick a color for each account. We match the chips, rows, and charts to it.
    </p>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Active accounts ({{ rows.length }})</h2>
      </div>

      <div v-if="accountRows.length > 0" class="ui-card-flush">
        <ul class="accounts ui-divider-list">
          <li v-for="row in accountRows" :key="row.account.id">
            <div class="acct essence" :style="row.style">
              <button type="button" class="acct-main" @click="openEditor(row.account)">
                <span class="lead">
                  <span
                    class="acct-avatar"
                    :style="{ color: row.avatarColor }"
                    aria-hidden="true"
                  >{{ row.initials }}</span>
                  <span class="left">
                    <span class="name">{{ row.account.name }}</span>
                    <span class="meta">{{ row.typeLabel }}</span>
                  </span>
                </span>
                <span class="right">
                  <span
                    class="balance amount"
                    :class="{ negative: row.negative }"
                  >{{ row.balanceLabel }}</span>
                  <span class="ladder" aria-hidden="true">
                    <i v-for="(shade, i) in row.shades" :key="i" :style="{ background: shade }"></i>
                  </span>
                </span>
              </button>
              <button
                type="button"
                class="acct-adjust"
                :aria-label="`Adjust ${row.account.name} balance`"
                @click="adjust.open(row.account)"
              >
                Adjust
              </button>
            </div>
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
    <Transition name="sheet">
      <AdjustBalanceSheet
        v-if="adjust.adjusting.value !== null"
        :key="adjust.adjusting.value.id"
        :account="adjust.adjusting.value"
        :current-balance="store.accountBalances.get(adjust.adjusting.value.id) ?? 0"
        :adjustments="store.balanceAdjustments"
        :today-iso="store.today"
        :busy="adjust.busy.value"
        :error="adjust.error.value"
        @confirm="adjust.confirm"
        @remove="adjust.remove"
        @close="adjust.close"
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
  gap: 10px;
  color: var(--color-text);
}

.acct-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
  transition: opacity var(--dur-press) var(--ease-standard);
}

.acct-main:active {
  opacity: 0.72;
}

.acct-adjust {
  flex: none;
  min-height: 36px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 700;
  white-space: nowrap;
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
