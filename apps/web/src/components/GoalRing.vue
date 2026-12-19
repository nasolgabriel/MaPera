<script setup lang="ts">
// Pure presentation: the progress fraction comes in as a prop (goal math lives in
// domain/savings). Single-value ring — DonutChart is annular/multi-slice, this is simpler.
// Matches the C1 wireframe: saffron progress on a muted track, % label in the hole.
import { computed } from 'vue';
import { useReveal } from '../composables/useReveal';

const props = withDefaults(defineProps<{ fraction: number; size?: number }>(), { size: 44 });

const revealed = useReveal(() => true);
const clamped = computed(() => Math.min(1, Math.max(0, props.fraction)));
const pct = computed(() => `${Math.round(clamped.value * 100)}%`);
const dashOffset = computed(() => 100 - clamped.value * 100);
</script>

<template>
  <div
    class="ring"
    role="img"
    :aria-label="`${pct} of goal`"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <svg class="ring-svg" viewBox="0 0 44 44" aria-hidden="true">
      <circle
        class="ring-track"
        cx="22"
        cy="22"
        r="18"
        fill="none"
        stroke="var(--color-muted)"
        stroke-width="5.5"
      />
      <circle
        v-if="clamped > 0"
        class="ring-fill"
        cx="22"
        cy="22"
        r="18"
        fill="none"
        stroke="var(--color-accent)"
        stroke-width="5.5"
        stroke-linecap="round"
        pathLength="100"
        stroke-dasharray="100"
        :stroke-dashoffset="revealed ? dashOffset : 100"
      />
    </svg>
    <span class="hole mono">{{ pct }}</span>
  </div>
</template>

<style scoped>
.ring {
  position: relative;
  flex: none;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.ring-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
  transform-origin: center;
  pointer-events: none;
}
.ring-fill {
  transition: stroke-dashoffset var(--dur-reveal) var(--ease-standard);
}
.hole {
  position: relative;
  width: 68%;
  height: 68%;
  border-radius: 50%;
  background: var(--surface-card);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--text-xs);
  font-weight: 800;
  color: var(--color-text);
}

@media (prefers-reduced-motion: reduce) {
  .ring-fill {
    transition: none !important;
  }
}
</style>
