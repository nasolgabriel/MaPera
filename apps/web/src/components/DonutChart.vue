<script setup lang="ts">
import { computed } from 'vue';
import { useReveal } from '../composables/useReveal';

export interface DonutSlice {
  key: string;
  fraction: number; 
  color: string;
  label: string;
}

const props = withDefaults(
  defineProps<{
    slices: DonutSlice[];
    size?: number;
    trackColor?: string;
  }>(),
  { size: 180, trackColor: 'var(--color-border)' },
);

const emit = defineEmits<{ select: [key: string] }>();

const revealed = useReveal();

const R_OUTER = 50;
const R_INNER = 34.5;

function point(radius: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: 50 + radius * Math.cos(rad), y: 50 + radius * Math.sin(rad) };
}

function arcPath(startDeg: number, endDeg: number): string {
  const sweep = Math.min(endDeg - startDeg, 359.98);
  const end = startDeg + sweep;
  const large = sweep > 180 ? 1 : 0;
  const o1 = point(R_OUTER, startDeg);
  const o2 = point(R_OUTER, end);
  const i2 = point(R_INNER, end);
  const i1 = point(R_INNER, startDeg);
  return [
    `M ${o1.x} ${o1.y}`,
    `A ${R_OUTER} ${R_OUTER} 0 ${large} 1 ${o2.x} ${o2.y}`,
    `L ${i2.x} ${i2.y}`,
    `A ${R_INNER} ${R_INNER} 0 ${large} 0 ${i1.x} ${i1.y}`,
    'Z',
  ].join(' ');
}

const arcs = computed(() => {
  let cursor = 0;
  return props.slices
    .filter((s) => s.fraction > 0)
    .map((s) => {
      const start = cursor * 360;
      cursor = Math.min(cursor + s.fraction, 1);
      return { ...s, d: arcPath(start, cursor * 360) };
    });
});
</script>

<template>
  <div class="donut" :class="{ revealed }" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg viewBox="0 0 100 100" role="img" aria-label="Spend by category" @contextmenu.prevent>
      <circle cx="50" cy="50" :r="(R_OUTER + R_INNER) / 2" fill="none" :stroke="trackColor" :stroke-width="R_OUTER - R_INNER" />
      <path
        v-for="a in arcs"
        :key="a.key"
        :d="a.d"
        :fill="a.color"
        class="slice"
        role="button"
        tabindex="0"
        :aria-label="a.label"
        @click="emit('select', a.key)"
        @keyup.enter="emit('select', a.key)"
      />
    </svg>
    <div class="center">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.donut {
  position: relative;
  opacity: 0;
  transform: scale(0.94);
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  transition:
    opacity var(--dur-reveal) var(--ease-standard),
    transform var(--dur-reveal) var(--ease-standard);
}
.donut.revealed {
  opacity: 1;
  transform: scale(1);
}
.donut svg {
  display: block;
  width: 100%;
  height: 100%;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.slice {
  cursor: pointer;
  outline: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  transform-origin: 50px 50px;
  transition:
    opacity var(--dur-press) var(--ease-standard),
    transform var(--dur-press) var(--ease-standard),
    filter var(--dur-press) var(--ease-standard);
}
.slice:hover,
.slice:focus-visible {
  opacity: 0.85;
}
.slice:active {
  transform: scale(0.98);
}
.slice:focus,
.slice:focus-visible {
  outline: none;
}
.slice:focus-visible {
  filter: brightness(1.08);
}
.center {
  position: absolute;
  inset: 16%;
  border-radius: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  text-align: center;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .donut {
    transform: none !important;
    transition-property: opacity !important;
    transition-duration: 120ms !important;
  }
  .slice {
    transition-property: opacity !important;
    transition-duration: 120ms !important;
  }
  .slice:active {
    transform: none !important;
  }
}
</style>
