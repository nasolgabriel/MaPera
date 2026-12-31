<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { hasFailingCheck, type CardHealth } from '../domain/credit';
import { essenceGradient, essenceInk, essenceShadow, sheenVars } from '../theme/essence';
import BackButton from '../components/BackButton.vue';
import CloseButton from '../components/CloseButton.vue';
import CreditCardHealth from '../components/CreditCardHealth.vue';
import { formatMonthLong, formatShortDate } from '../utils/dateFormat';
import { formatPesoCompact, formatPesoShort, formatPesoSpaced } from '../utils/money';

const store = useLedgerStore();
const router = useRouter();

const selectedCardId = ref<string | null>(null);

const monthLabel = computed(() => formatMonthLong(store.month));
const cards = computed(() => store.creditCardsView);

const selectedCard = computed<CardHealth | null>(
  () => cards.value.find((c) => c.account.id === selectedCardId.value) ?? cards.value[0] ?? null,
);

const totalOwed = computed(() =>
  cards.value.reduce((sum, c) => sum + Math.max(0, c.owed), 0),
);

const tilesLayoutClass = computed(() => {
  if (cards.value.length >= 3) return 'tiles-scroll scroll-x-hidden';
  if (cards.value.length === 2) return 'tiles-pair';
  return 'tiles-single';
});

function tileStyle(card: CardHealth): Record<string, string> {
  return {
    background: essenceGradient(card.account.essence_color),
    color: essenceInk(card.account.essence_color),
    '--tile-shadow': essenceShadow(card.account.essence_color),
    ...sheenVars(card.account.sheen_color ?? null),
  };
}

function tileSubColor(card: CardHealth): string {
  return essenceInk(card.account.essence_color) === '#141E35'
    ? 'rgba(20, 30, 53, 0.74)'
    : 'rgba(255, 255, 255, 0.80)';
}

function tileDotColor(card: CardHealth): string {
  if (hasFailingCheck(card)) return '#FF7B72';
  if (card.checks.paidInFull === 'pending') return '#FFD65A';
  return '#4CC383';
}

function tileFooter(card: CardHealth): string {
  if (card.checks.paidInFull === 'bad') {
    return `Overdue · ${formatPesoShort(card.remainingStatement)} left`;
  }
  if (card.checks.paidInFull === 'pending') {
    return `Due ${formatShortDate(card.dueDate)} · ${formatPesoShort(card.remainingStatement)} left`;
  }
  if (card.utilization !== null) {
    return `Cleared · ${Math.round(card.utilization)}% used`;
  }
  return 'Cleared';
}

function payCard(card: CardHealth): void {
  const payAmount =
    card.owed <= 0
      ? 0
      : card.remainingStatement > 0
        ? card.remainingStatement
        : card.owed;
  void router.push({
    path: '/log',
    query: {
      kind: 'saving',
      to: card.account.id,
      ...(payAmount > 0 ? { amount: String(payAmount) } : {}),
    },
  });
}

onMounted(() => store.ensureLoaded());
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/" label="Back to Budget" />
      <h1 class="title">Card health · {{ monthLabel }}</h1>
      <CloseButton />
    </header>

    <template v-if="cards.length > 0">
      <div class="total-strip">
        <span class="total-label">
          Total owed · {{ cards.length }} {{ cards.length === 1 ? 'card' : 'cards' }}
        </span>
        <strong class="total-amount mono">{{ formatPesoSpaced(totalOwed) }}</strong>
      </div>

      <div :class="['tiles-wrap', tilesLayoutClass]" role="group" aria-label="Credit cards">
        <button
          v-for="card in cards"
          :key="card.account.id"
          type="button"
          class="sheen-tile ui-sheen"
          :class="{ selected: selectedCard?.account.id === card.account.id }"
          :style="tileStyle(card)"
          :aria-pressed="selectedCard?.account.id === card.account.id"
          @click="selectedCardId = card.account.id"
        >
          <span class="tile-top">
            <span class="tile-name">{{ card.account.name }}</span>
            <span
              class="tile-dot"
              :style="{ background: tileDotColor(card) }"
              aria-hidden="true"
            />
          </span>

          <span class="tile-mid">
            <span class="tile-kind" :style="{ color: tileSubColor(card) }">
              {{ card.owed < 0 ? 'In credit' : 'Owed' }}
            </span>
            <span class="tile-balance amount">
              {{ card.owed < 0 ? '+' : '' }}{{ formatPesoCompact(Math.abs(card.owed)) }}
            </span>
          </span>

          <span class="tile-foot" :style="{ color: tileSubColor(card) }">
            {{ tileFooter(card) }}
          </span>
        </button>
      </div>

      <CreditCardHealth
        v-if="selectedCard"
        :card="selectedCard"
        :month-label="monthLabel"
        @pay="payCard(selectedCard)"
      />
    </template>

    <div v-else class="empty-box">
      <p class="empty">
        No credit cards yet. Add one in Accounts to track your limit and rewards.
      </p>
      <button type="button" class="add-card" @click="router.push('/accounts')">Add credit card</button>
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
  gap: 14px;
}

.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}

.total-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 4px;
}

.total-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.total-amount {
  font-size: var(--text-base);
  font-weight: 800;
  color: var(--color-text);
}

.tiles-wrap {
  padding: 4px 0 6px;
}

.tiles-single {
  display: grid;
  grid-template-columns: 1fr;
}

.tiles-pair {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

.tiles-scroll {
  display: flex;
  gap: 12px;
  scroll-snap-type: x mandatory;
  padding-inline: 2px;
}

.tiles-scroll .sheen-tile {
  flex: 0 0 164px;
  width: 164px;
  scroll-snap-align: start;
}

.sheen-tile {
  min-height: 122px;
  min-width: 0;
  padding: 14px;
  border-radius: 20px;
  text-align: left;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12px;
  transition:
    transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1),
    box-shadow 180ms ease;
}

.sheen-tile.selected {
  transform: translateY(-2px);
  box-shadow:
    0 12px 24px -6px var(--tile-shadow),
    0 0 0 2px var(--sheen-ring);
}

.sheen-tile:not(.selected) {
  box-shadow: 0 3px 10px rgba(15, 23, 42, 0.12);
}

.sheen-tile:active {
  transform: scale(0.985);
}

.tile-top,
.tile-mid,
.tile-foot {
  position: relative;
  z-index: 1;
}

.tile-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.tile-name {
  font-size: var(--text-sm);
  font-weight: 800;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tile-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
  box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.18);
}

.tile-mid {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tile-kind {
  font-size: var(--text-xs);
  font-weight: 600;
}

.tile-balance {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.05;
}

.tile-foot {
  font-size: var(--text-xs);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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

@media (prefers-reduced-motion: reduce) {
  .sheen-tile {
    transition-property: box-shadow !important;
    transition-duration: 120ms !important;
  }
  .sheen-tile.selected,
  .sheen-tile:active {
    transform: none !important;
  }
}
</style>
