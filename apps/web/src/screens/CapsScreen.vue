<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import BackButton from '../components/BackButton.vue';
import BudgetBar from '../components/BudgetBar.vue';
import CategoryIcon from '../components/CategoryIcon.vue';

const store = useLedgerStore();

const editing = ref(false);
const saving = ref(false);
const validationError = ref<string | null>(null);
const drafts = ref(new Map<string, string>());

const monthLabel = computed(() => {
  const [y, m] = store.month.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'long' });
});

const expenseCategories = computed(() => store.categories.filter((c) => c.kind === 'expense'));

const rows = computed(() =>
  editing.value
    ? expenseCategories.value
    : expenseCategories.value.filter((c) => store.capsByCategory.has(c.id)),
);

const uncategorizedSpent = computed(
  () => store.spendSlices.find((s) => s.category_id === null)?.amount ?? 0,
);

function pesoWhole(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  return `${sign}₱ ${Math.floor(Math.abs(centavos) / 100).toLocaleString('en-PH')}`;
}

function centavosFromText(text: string): number | null {
  const trimmed = text.trim().replace(/,/g, '');
  if (trimmed === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  return parseInt(whole!, 10) * 100 + parseInt(frac.padEnd(2, '0') || '0', 10);
}

function textFromCentavos(centavos: number): string {
  return centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2);
}

function startEditing(): void {
  validationError.value = null;
  drafts.value = new Map(
    expenseCategories.value.map((c) => {
      const cap = store.capsByCategory.get(c.id);
      return [c.id, cap === undefined ? '' : textFromCentavos(cap)];
    }),
  );
  editing.value = true;
}

async function saveEdits(): Promise<void> {
  if (saving.value) return;
  validationError.value = null;
  const parsed = new Map<string, number>();
  for (const c of expenseCategories.value) {
    const draft = drafts.value.get(c.id) ?? '';
    const centavos = centavosFromText(draft);
    if (centavos === null) {
      validationError.value = `Enter a valid peso amount for ${c.name}.`;
      return;
    }
    parsed.set(c.id, centavos);
  }
  saving.value = true;
  try {
    for (const c of expenseCategories.value) {
      const centavos = parsed.get(c.id) ?? 0;
      const current = store.capsByCategory.get(c.id) ?? 0;
      if (centavos !== current) await store.setCap(c.id, centavos);
    }
    editing.value = false;
  } finally {
    saving.value = false;
  }
}

function setDraft(id: string, e: Event): void {
  validationError.value = null;
  drafts.value.set(id, (e.target as HTMLInputElement).value);
}

onMounted(async () => {
  if (!store.loaded) await store.load();
});
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/" label="Back to Budget" />
      <h1 class="title">Budgets · {{ monthLabel }}</h1>
    </header>

    <!-- Division 1: Daily Allowance Hero -->
    <section v-if="store.capTotal > 0 && store.safeSpendToday !== null" class="safe-card">
      <div class="safe-copy">
        <span class="safe-label">Safe to spend today</span>
        <span class="safe-days">{{ store.daysLeft }} {{ store.daysLeft === 1 ? 'day' : 'days' }} remaining in {{ monthLabel }}</span>
      </div>
      <span class="safe-value amount">{{ pesoWhole(store.safeSpendToday) }}/day</span>
    </section>
    <p v-else-if="store.capTotal === 0" class="safe-hint">Set caps below to see your daily safe spend</p>

    <!-- Division 2: Category Limits -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">{{ editing ? 'Set monthly limits' : 'Category caps' }}</h2>
      </div>

      <div class="ui-card-flush bars ui-divider-list">
        <template v-for="c in rows" :key="c.id">
          <div v-if="editing" class="edit-row">
            <span class="edit-lead">
              <span class="ui-icon-circle"><CategoryIcon :name="c.icon" :size="18" /></span>
              <span class="edit-label">{{ c.name }}</span>
            </span>
            <label class="edit-field mono">
              <span>₱</span>
              <input
                inputmode="decimal"
                :value="drafts.get(c.id) ?? ''"
                :aria-label="`${c.name} cap`"
                placeholder="No cap"
                @input="setDraft(c.id, $event)"
              />
            </label>
          </div>
          <div v-else class="bar-row">
            <BudgetBar
              :label="c.name"
              :icon="c.icon"
              :spent="store.spentByCappedCategory.get(c.id) ?? 0"
              :cap="store.capsByCategory.get(c.id) ?? 0"
              :used="store.usedByCategory.get(c.id) ?? null"
            />
          </div>
        </template>
        <p v-if="rows.length === 0" class="empty">No caps set — tap Edit caps below to add limits.</p>
      </div>
    </section>

    <div v-if="uncategorizedSpent > 0" class="uncat ui-card">
      <span>Uncategorized spend</span>
      <span class="amount">{{ pesoWhole(uncategorizedSpent) }}</span>
    </div>

    <p v-if="validationError !== null" class="cap-error" role="alert">{{ validationError }}</p>

    <button v-if="!editing" type="button" class="edit-btn" @click="startEditing">Edit caps</button>
    <div v-else class="edit-actions">
      <button type="button" class="cancel-btn" :disabled="saving" @click="editing = false; validationError = null">Cancel</button>
      <button type="button" class="save-btn" :disabled="saving" @click="saveEdits">{{ saving ? '…' : 'Save caps' }}</button>
    </div>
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

.safe-card {
  border-radius: 20px;
  background: var(--hero-bg);
  border: var(--hero-border);
  padding: 16px 18px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.safe-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.safe-label {
  font-size: var(--text-base);
  font-weight: 700;
  color: #F8FAFC;
}

.safe-days {
  font-size: var(--text-xs);
  color: #93A1B8;
}

.safe-value {
  font-size: 20px;
  font-weight: 800;
  color: #FFC93E;
  flex: none;
}

.safe-hint {
  margin: 0;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--surface-subtle);
  font-size: var(--text-sm);
  color: var(--color-textDim);
  text-align: center;
}

.bar-row {
  padding: 12px 0;
}

.empty {
  margin: 0;
  padding: 16px 0;
  font-size: var(--text-base);
  color: var(--color-textDim);
}

.edit-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
}

.edit-lead {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.edit-label {
  font-size: var(--text-md);
  font-weight: 700;
}

.edit-field {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  background: var(--surface-subtle);
  font-size: var(--text-base);
  color: var(--color-textDim);
}

.edit-field:focus-within {
  outline: 2px solid var(--color-primary);
}

.edit-field input {
  width: 96px;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
  font-weight: 700;
  text-align: right;
}

.edit-field input:focus {
  outline: none;
}

.uncat {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
  font-size: var(--text-base);
  color: var(--color-textDim);
}

.uncat .amount {
  color: var(--color-text);
}

.cap-error {
  margin: 0;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--surface-danger-tint);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-danger);
}

.edit-btn {
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}

.edit-actions {
  position: sticky;
  bottom: 0;
  display: flex;
  gap: 10px;
  padding: 8px 0 4px;
  background: var(--surface-canvas);
  z-index: 10;
}

.cancel-btn:disabled,
.save-btn:disabled {
  opacity: 0.45;
}

.cancel-btn {
  flex: 1;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  box-shadow: var(--shadow-card);
  font-size: var(--text-base);
  font-weight: 700;
}

.save-btn {
  flex: 2;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
</style>
