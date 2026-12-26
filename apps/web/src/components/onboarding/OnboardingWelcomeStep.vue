<script setup lang="ts">
import { RouterLink } from 'vue-router';
import BrandMark from '../BrandMark.vue';
import CategoryIcon from '../CategoryIcon.vue';

defineEmits<{
  start: [];
}>();
</script>

<template>
  <section class="step-body step-enter">
    <div class="step-top">
      <div class="welcome-head">
        <BrandMark class="emblem" :size="68" shape="squircle" />
        <h1 class="heading-xl">Welcome to MaPera</h1>
        <p class="subtitle">
          Track your daily spending offline. Setup takes about
          <strong class="subtitle-strong">45 seconds</strong>, and you can edit it later.
        </p>
      </div>

      <ul class="ui-card-flush ui-divider-list">
        <li class="promise-row">
          <span class="ui-icon-circle">
            <CategoryIcon name="shield" :size="18" />
          </span>
          <div class="promise-copy">
            <div class="promise-title">Offline &amp; private</div>
            <div class="promise-sub">
              Your data stays on your phone. Skip bank logins and sign-ups.
            </div>
          </div>
        </li>
        <li class="promise-row">
          <span class="ui-icon-circle accent-circle">
            <CategoryIcon name="wallet" :size="18" />
          </span>
          <div class="promise-copy">
            <div class="promise-title">Made for Philippine pesos</div>
            <div class="promise-sub">
              Budget caps, savings streaks, credit cards, and PH fare discounts.
            </div>
          </div>
        </li>
        <li class="promise-row">
          <span class="ui-icon-circle">
            <CategoryIcon name="database" :size="18" />
          </span>
          <div class="promise-copy">
            <div class="promise-title">Take your data with you</div>
            <div class="promise-sub">
              Export encrypted backups or CSV spreadsheets anytime.
            </div>
          </div>
        </li>
      </ul>
    </div>

    <div class="step-actions">
      <button type="button" class="btn-primary" @click="$emit('start')">
        Get started
      </button>
      <div class="restore-hint">
        <span>Already have a backup?</span>
        <RouterLink to="/backup?from=onboarding" class="restore-link">
          Restore it
        </RouterLink>
      </div>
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

.welcome-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  padding-top: 8px;
}

.emblem {
  filter: drop-shadow(0 6px 16px rgba(22, 33, 58, 0.14));
}

.heading-xl {
  margin: 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.2;
}

.subtitle {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--color-textDim);
}

.subtitle-strong {
  color: var(--color-text);
  font-weight: 700;
}

.promise-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 0;
}

.accent-circle {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

.promise-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.promise-title {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-text);
}

.promise-sub {
  font-size: var(--text-sm);
  line-height: 1.45;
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

.restore-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.restore-link {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  font-weight: 700;
  color: var(--color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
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