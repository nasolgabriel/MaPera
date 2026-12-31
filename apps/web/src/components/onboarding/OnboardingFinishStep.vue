<script setup lang="ts">
import type { ThemePreference } from '../../theme/tokens';
import { formatPesoCompact as formatPeso } from '../../utils/money';
import CategoryIcon from '../CategoryIcon.vue';
import { THEME_OPTIONS } from './types';

defineProps<{
  totalStartingBalance: number;
  totalLiveMonthCap: number;
  activeWalletCount: number;
  holdShortcutLabel: string;
  themePreference: ThemePreference;
  lockEnabled: boolean;
}>();

defineEmits<{
  'select-theme': [pref: ThemePreference];
  'open-pin': [];
  finish: [];
}>();
</script>

<template>
  <section class="step-body step-enter">
    <div class="step-top">
      <div>
        <h1 class="heading-lg">You’re ready to track</h1>
        <p class="step-blurb">
          Change these settings in More later.
        </p>
      </div>

      <div class="hero-summary">
        <div class="hero-grid">
          <div>
            <div class="hero-label">Starting balance</div>
            <div class="hero-val-accent amount">
              {{ formatPeso(totalStartingBalance) }}
            </div>
          </div>
          <div>
            <div class="hero-label">Monthly budget</div>
            <div class="hero-val amount">
              {{ totalLiveMonthCap > 0 ? formatPeso(totalLiveMonthCap) : 'None yet' }}
            </div>
          </div>
        </div>
        <div class="hero-foot">
          <span>
            {{ activeWalletCount }}
            {{ activeWalletCount === 1 ? 'wallet' : 'wallets' }} set up
          </span>
          <span>Hold +: {{ holdShortcutLabel }}</span>
        </div>
      </div>

      <div class="ui-card theme-card">
        <div class="theme-lead">
          <span class="theme-icon">
            <CategoryIcon name="sun" :size="17" />
          </span>
          <span class="theme-title">Appearance</span>
        </div>
        <div class="theme-pills" role="group" aria-label="Appearance">
          <button
            v-for="opt in THEME_OPTIONS"
            :key="opt.value"
            type="button"
            class="theme-pill"
            :class="{ active: themePreference === opt.value }"
            :aria-pressed="themePreference === opt.value"
            @click="$emit('select-theme', opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <button type="button" class="ui-card pin-row" @click="$emit('open-pin')">
        <span class="pin-lead">
          <span class="ui-icon-circle" :class="{ 'pin-enabled': lockEnabled }">
            <CategoryIcon :name="lockEnabled ? 'check' : 'lock'" :size="17" />
          </span>
          <span class="pin-copy">
            <span class="pin-title">PIN &amp; biometric lock</span>
            <span class="pin-sub">
              {{ lockEnabled ? 'Enabled (opt-in)' : 'Optional · encrypts your ledger' }}
            </span>
          </span>
        </span>
        <span class="pin-action" :class="{ enabled: lockEnabled }">
          {{ lockEnabled ? 'Change' : 'Set up' }}
        </span>
      </button>
    </div>

    <div class="step-actions">
      <button type="button" class="btn-primary" @click="$emit('finish')">
        Open Budget Home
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

.hero-summary {
  padding: 16px;
  border-radius: var(--radius-card);
  background: var(--hero-bg);
  border: var(--hero-border);
  color: #FCFCFD;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hero-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

.hero-label {
  font-size: 12px;
  color: rgba(248, 250, 252, 0.75);
}

.hero-val-accent {
  margin-top: 2px;
  font-size: 20px;
  color: #FFC93E;
}

.hero-val {
  margin-top: 2px;
  font-size: 20px;
  color: #FCFCFD;
}

.hero-foot {
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.16);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: rgba(248, 250, 252, 0.8);
}

.theme-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
}

.theme-lead {
  display: flex;
  align-items: center;
  gap: 8px;
}

.theme-icon {
  color: var(--color-primary);
  display: inline-flex;
}

.theme-title {
  font-size: var(--text-sm);
  font-weight: 700;
}

.theme-pills {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
}

.theme-pill {
  min-height: 44px;
  min-width: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  font-size: 12px;
  font-weight: 600;
  color: var(--color-textDim);
}

.theme-pill.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.pin-row {
  width: 100%;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
}

.pin-lead {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.pin-enabled {
  background: var(--surface-success-tint);
  color: var(--color-success);
}

.pin-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pin-title {
  font-size: var(--text-sm);
  font-weight: 700;
}

.pin-sub {
  font-size: 12px;
  color: var(--color-textDim);
}

.pin-action {
  flex: none;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-primary);
}

.pin-action.enabled {
  color: var(--color-success);
}

@media (prefers-reduced-motion: reduce) {
  .step-enter {
    animation: none !important;
    transform: none !important;
  }

  .btn-primary {
    transition-duration: 120ms !important;
  }

  .btn-primary:active:not(:disabled) {
    transform: none !important;
  }
}
</style>