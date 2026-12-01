<script setup lang="ts">
// §7.8 Credit-card health (wireframe D3). One panel per active credit card, for the month
// the Budget home is showing — income_share and paid_in_full are both month-scoped (§8.6).
// Every figure comes from the store's domain-wired creditCardsView (§4: no math in the .vue).
import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import BackButton from '../components/BackButton.vue';
import CreditCardHealth from '../components/CreditCardHealth.vue';

const store = useLedgerStore();
const router = useRouter();

/** 'YYYY-MM' → 'July' — the month every figure on this screen is scoped to. */
const monthLabel = computed(() => {
  const [y, m] = store.month.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'long' });
});

onMounted(async () => {
  if (!store.loaded) await store.load();
});
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/" label="Back to Budget" />
      <h1 class="title">Card health · {{ monthLabel }}</h1>
    </header>

    <CreditCardHealth
      v-for="card in store.creditCardsView"
      :key="card.account.id"
      :card="card"
      :month-label="monthLabel"
    />

    <div v-if="store.creditCardsView.length === 0" class="empty-box">
      <p class="empty">
        No credit cards yet. Add one in Accounts to track utilization, spend share, and points.
      </p>
      <button type="button" class="add-card" @click="router.push('/accounts')">Add credit card</button>
    </div>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  /* clear the fixed hub button + safe area, like the other screens */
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
.empty-box {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}
.empty {
  margin: 0;
  padding: 8px 2px 0;
  font-size: var(--text-base);
  line-height: 1.6;
  color: var(--color-textDim);
}
.add-card {
  min-height: 48px;
  padding: 0 20px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
</style>
