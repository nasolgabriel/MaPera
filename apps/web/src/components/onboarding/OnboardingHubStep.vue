<script setup lang="ts">
import { onMounted } from 'vue';
import CategoryIcon from '../CategoryIcon.vue';
import HubTutorialCard from '../HubTutorialCard.vue';
import { PLUS_HOLD_OPTIONS, type PlusStyle } from '../../navigation/navSettings';
import { useNavStore } from '../../stores/nav';

defineProps<{
  hubTapped: boolean;
  hubHeld: boolean;
}>();

defineEmits<{
  tapped: [];
  held: [];
  continue: [];
}>();

const nav = useNavStore();

onMounted(() => {
  nav.hydrate();
});

const STYLE_OPTIONS: ReadonlyArray<{ id: PlusStyle; label: string }> = [
  { id: 'gold', label: 'Gold' },
  { id: 'navy', label: 'Navy' },
];
</script>

<template>
  <section class="step-body step-enter">
    <div class="step-top">
      <div>
        <h1 class="heading-lg">Meet your bottom dock</h1>
        <p class="step-blurb">
          Switch tabs from the dock. Tap <strong>+</strong> to log, or hold it for a shortcut.
        </p>
      </div>

      <HubTutorialCard
        :tapped="hubTapped"
        :held="hubHeld"
        @tapped="$emit('tapped')"
        @held="$emit('held')"
      />

      <div class="pref-group">
        <span class="pref-label">+ Button style</span>
        <div class="style-pills" role="group" aria-label="Plus button style">
          <button
            v-for="opt in STYLE_OPTIONS"
            :key="opt.id"
            type="button"
            class="style-pill"
            :class="{ active: nav.plusStyle === opt.id }"
            :aria-pressed="nav.plusStyle === opt.id"
            @click="nav.setPlusStyle(opt.id)"
          >
            <span class="style-dot" :class="opt.id" aria-hidden="true"></span>
            <span>{{ opt.label }}</span>
          </button>
        </div>
      </div>

      <div class="pref-group">
        <span class="pref-label">Hold + shortcut (350ms)</span>
        <div class="shortcut-strip scroll-x-hidden" role="group" aria-label="Hold shortcut">
          <button
            v-for="opt in PLUS_HOLD_OPTIONS"
            :key="opt.id"
            type="button"
            class="shortcut-chip"
            :class="{ active: nav.plusHoldAction === opt.id }"
            :aria-pressed="nav.plusHoldAction === opt.id"
            @click="nav.setPlusHoldAction(opt.id)"
          >
            <CategoryIcon :name="opt.icon" :size="15" aria-hidden="true" />
            <span>{{ opt.label }}</span>
          </button>
        </div>
      </div>
    </div>

    <div class="step-actions">
      <button type="button" class="btn-primary" @click="$emit('continue')">
        Continue
      </button>
    </div>
  </section>
</template>

<style scoped>
.step-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding-top: 6px;
}

.step-enter {
  animation: stepSlideIn 220ms var(--ease-standard);
}

@keyframes stepSlideIn {
  from {
    opacity: 0;
    transform: translateY(7px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.step-top {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.step-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 4px;
}

.heading-lg {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.25;
  text-wrap: balance;
}

.step-blurb {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-textDim);
}

.btn-primary {
  width: 100%;
  min-height: 46px;
  border-radius: 12px;
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
  transition:
    transform var(--dur-press) var(--ease-standard),
    opacity 120ms ease;
}

.btn-primary:active:not(:disabled) {
  transform: scale(0.985);
}

.btn-primary:disabled {
  opacity: 0.5;
}

.pref-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pref-label {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-textDim);
}

.style-pills {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.style-pill {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1.5px solid var(--color-border);
  transition:
    border-color 140ms ease,
    color 140ms ease,
    transform var(--dur-press) var(--ease-standard);
}

.style-pill:active {
  transform: scale(0.97);
}

.style-pill.active {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.style-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
}

.style-dot.gold {
  background: var(--color-accent);
}

.style-dot.navy {
  background: #1B2844;
  border: 1.5px solid rgba(255, 201, 62, 0.7);
}

.shortcut-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 2px;
  -webkit-overflow-scrolling: touch;
}

.shortcut-chip {
  flex: none;
  min-height: 44px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  font-size: var(--text-xs);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease,
    transform var(--dur-press) var(--ease-standard);
}

.shortcut-chip:active {
  transform: scale(0.97);
}

.shortcut-chip.active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-onPrimary);
}

@media (prefers-reduced-motion: reduce) {
  .step-enter {
    animation: none !important;
    transform: none !important;
  }

  .btn-primary,
  .style-pill,
  .shortcut-chip {
    transition-duration: 120ms !important;
  }

  .btn-primary:active:not(:disabled),
  .style-pill:active,
  .shortcut-chip:active {
    transform: none !important;
  }
}
</style>
