<script setup lang="ts">
import CategoryIcon from '../CategoryIcon.vue';
import HubTutorialCard from '../HubTutorialCard.vue';

defineProps<{
  hubTapped: boolean;
  hubHeld: boolean;
}>();

defineEmits<{
  tapped: [];
  held: [];
  continue: [];
}>();
</script>

<template>
  <section class="step-body step-enter">
    <div class="step-top">
      <div>
        <h1 class="heading-lg">Use one button to log and navigate</h1>
        <p class="step-blurb">
          Try tapping and holding the practice Hub below.
        </p>
      </div>

      <ul class="ui-card-flush ui-divider-list">
        <li class="check-row">
          <div class="check-copy">
            <div class="check-title">Tap &rarr; Log Entry</div>
            <div class="check-sub">Add an expense, income, or saving in 2 taps.</div>
          </div>
          <span class="check-badge" :class="{ done: hubTapped }" aria-hidden="true">
            <CategoryIcon v-if="hubTapped" name="check" :size="14" />
            <span v-else>1</span>
          </span>
        </li>
        <li class="check-row">
          <div class="check-copy">
            <div class="check-title">Hold &rarr; Navigation Hub</div>
            <div class="check-sub">Switch to Budget, Savings, Stats, or More.</div>
          </div>
          <span class="check-badge" :class="{ done: hubHeld }" aria-hidden="true">
            <CategoryIcon v-if="hubHeld" name="check" :size="14" />
            <span v-else>2</span>
          </span>
        </li>
      </ul>

      <HubTutorialCard
        :tapped="hubTapped"
        :held="hubHeld"
        @tapped="$emit('tapped')"
        @held="$emit('held')"
      />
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

.check-row {
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.check-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.check-title {
  font-size: var(--text-sm);
  font-weight: 700;
}

.check-sub {
  font-size: 12px;
  color: var(--color-textDim);
}

.check-badge {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-subtle);
  color: var(--color-textDim);
  font-size: 12px;
  font-weight: 700;
}

.check-badge.done {
  background: var(--color-success);
  color: #FFFFFF;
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