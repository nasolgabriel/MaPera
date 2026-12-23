<script setup lang="ts">
// §7.5 Monthly dues — expanded breakdown (wireframe B2), a bottom sheet like the other
// sheets. Dark hero (due total + still-due), one row per due (name, due date, loan count,
// paid ✓ or "Log it"), next-month projection + diff note. No charts. Numbers come from the
// store's domain-wired computeds (§4); "Log it" is the only thing that makes a due hit E.
import { useSheetGuard } from '../composables/useSheetGuard';
import type { DueRow, NextMonthDues } from '../domain/dues';

const props = defineProps<{
  rows: DueRow[];
  total: number;
  stillDue: number;
  month: string; // 'YYYY-MM'
  nextMonth: NextMonthDues;
  busyId?: string | null;
}>();
const emit = defineEmits<{ logDue: [id: string]; close: [] }>();

useSheetGuard(() => emit('close'));

const KIND_LABEL: Record<DueRow['kind'], string> = {
  subscription: 'subscription', loan: 'loan', bill: 'bill', transfer: 'transfer',
};

function pesoWhole(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  const opts = abs % 100 === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `${sign}₱ ${(abs / 100).toLocaleString('en-PH', opts)}`;
}

function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'long' });
}

function ordinal(day: number): string {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  return `${day}${['th', 'st', 'nd', 'rd'][day % 10] ?? 'th'}`;
}

/** "due 15th · subscription" or "due 30th · loan · 14 of 24". */
function subtitle(row: DueRow): string {
  let s = `due ${ordinal(row.dueDay)} · ${KIND_LABEL[row.kind]}`;
  if (row.loanTotal !== null && row.loanRemaining !== null) {
    s += ` · ${row.loanTotal - row.loanRemaining} of ${row.loanTotal}`;
  }
  return s;
}

const diffNote = (): string | null => {
  if (props.nextMonth.reason === null) return null;
  const sign = props.nextMonth.delta >= 0 ? '+' : '−';
  return `${sign}${pesoWhole(Math.abs(props.nextMonth.delta)).replace('₱ ', '₱')} · ${props.nextMonth.reason}`;
};
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" aria-label="Monthly dues">
      <!-- Monthly dues summary and remaining balance -->
      <div class="hero">
        <span class="hero-label">Due this month · {{ monthName(month) }}</span>
        <span class="hero-amount amount">{{ pesoWhole(total) }}</span>
        <span class="hero-sub mono">{{ pesoWhole(stillDue) }} still due</span>
      </div>

      <ul class="rows">
        <li v-for="row in rows" :key="row.id" class="row">
          <span class="row-info">
            <span class="row-name">{{ row.name }}</span>
            <span class="row-sub mono">{{ subtitle(row) }}</span>
          </span>
          <span class="row-amount mono">{{ pesoWhole(row.amount) }}</span>
          <span v-if="row.paid" class="paid-pill" aria-label="Paid">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20 6L9 17l-5-5" />
            </svg>
          </span>
          <button
            v-else
            type="button"
            class="log-it"
            :disabled="busyId !== null && busyId !== undefined"
            @click="emit('logDue', row.id)"
          >
            {{ busyId === row.id ? '…' : 'Log it' }}
          </button>
        </li>
        <li v-if="rows.length === 0" class="empty">No dues this month.</li>
      </ul>

      <div class="next">
        <div class="next-head">
          <span class="next-label">Next month</span>
          <span class="next-amount mono">{{ pesoWhole(nextMonth.total) }}</span>
        </div>
        <span v-if="diffNote()" class="next-diff mono">{{ diffNote() }}</span>
      </div>

      <p class="foot">Marking a due paid logs the transaction once and updates your budget.</p>

      <button class="close" @click="emit('close')">Close</button>
    </section>
  </div>
</template>

<style scoped>
.hero {
  border-radius: 18px;
  background: var(--hero-subtle-bg);
  border: var(--hero-subtle-border);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.hero-label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: #93A1B8;
}
.hero-amount {
  font-size: 26px;
  font-weight: 800;
  color: #ffc93e; /* saffron money moment (§5) */
}
.hero-sub {
  font-size: var(--text-sm);
  color: #DCE4F2;
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 2px;
  border-bottom: 1px solid var(--divider-subtle);
}
.row-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row-name {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-text);
}
.row-sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
.row-amount {
  font-size: var(--text-base);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text);
}
.paid-pill {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--color-success);
  color: #FFFFFF;
}
.log-it {
  flex: none;
  min-height: 44px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-sm);
  font-weight: 700;
}
.log-it:disabled {
  opacity: 0.4;
}
.empty {
  padding: 12px 2px;
  font-size: var(--text-base);
  color: var(--color-textDim);
}
.next {
  border-radius: 14px;
  background: var(--surface-subtle);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.next-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.next-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}
.next-amount {
  font-size: var(--text-md);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text);
}
.next-diff {
  font-size: var(--text-xs);
  color: var(--color-accentText);
}
.foot {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
.close {
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  font-size: var(--text-base);
  font-weight: 700;
}
</style>
