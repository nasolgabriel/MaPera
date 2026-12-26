<script setup lang="ts">
import CategoryIcon from './CategoryIcon.vue';
import type { Transaction } from '../db/repositories/types';

export interface TransactionRowItem {
  id: string;
  kind: Transaction['kind'];
  title: string;
  subline: string;
  icon: string;
  amount: string;
  date: string;
}

defineProps<{
  row: TransactionRowItem;
  dragging: boolean;
  offset: number;
}>();

const emit = defineEmits<{
  pointerdown: [e: PointerEvent];
  pointermove: [e: PointerEvent];
  pointerup: [];
  pointercancel: [];
  click: [];
  delete: [];
}>();
</script>

<template>
  <li class="txn">
    <button
      type="button"
      class="txn-delete"
      :aria-label="`Delete ${row.title}`"
      @click="emit('delete')"
    >
      Delete
    </button>
    <div
      class="txn-row"
      :class="{ dragging, transfer: row.kind === 'transfer' }"
      :style="{ transform: `translateX(${offset}px)` }"
      @pointerdown="emit('pointerdown', $event)"
      @pointermove="emit('pointermove', $event)"
      @pointerup="emit('pointerup')"
      @pointercancel="emit('pointercancel')"
      @lostpointercapture="emit('pointercancel')"
      @click="emit('click')"
    >
      <span class="txn-main">
        <span
          class="txn-badge"
          :class="{ transfer: row.kind === 'transfer', income: row.kind === 'income' }"
        >
          <CategoryIcon :name="row.icon" :size="18" :stroke-width="1.9" />
        </span>
        <span class="txn-copy">
          <span class="txn-title">{{ row.title }}</span>
          <span class="txn-sub">{{ row.subline }}</span>
        </span>
      </span>
      <span class="txn-meta">
        <span :class="['txn-amount', 'mono', row.kind]">{{ row.amount }}</span>
        <span class="txn-date mono">{{ row.date }}</span>
      </span>
    </div>
  </li>
</template>

<style scoped>
.txn {
  position: relative;
  overflow: hidden;
}

.txn-delete {
  position: absolute;
  inset: 4px 0 4px auto;
  width: 84px;
  border-radius: 12px;
  background: var(--color-danger);
  color: #FFFFFF;
  font-size: var(--text-sm);
  font-weight: 700;
}

.txn-row {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding: 10px 0;
  background: var(--surface-card);
  cursor: pointer;
  touch-action: pan-y;
  transition: transform 0.18s ease;
}

.txn-row.dragging {
  transition: none;
}

.txn-main {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.txn-badge {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-danger-tint);
  color: var(--color-danger);
}

.txn-badge.income {
  background: var(--surface-success-tint);
  color: var(--color-success);
}

.txn-badge.transfer {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

.txn-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.txn-title {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.txn-sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.txn-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex: none;
}

.txn-amount {
  font-size: var(--text-base);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-danger);
}

.txn-amount.income {
  color: var(--color-success);
}

.txn-amount.transfer {
  color: var(--color-accentText);
}

.txn-date {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

@media (prefers-reduced-motion: reduce) {
  .txn-row {
    transition: none;
  }
}
</style>
