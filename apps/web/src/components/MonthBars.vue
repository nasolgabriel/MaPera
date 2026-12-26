<script setup lang="ts">
import { computed } from 'vue';
import { useChartScrub } from '../composables/useChartScrub';
import { useReveal } from '../composables/useReveal';
import { formatMonthShort, formatMonthShortYear } from '../utils/dateFormat';
import { formatMomChange, formatPesoRounded } from '../utils/money';
import ChartTooltip from './ChartTooltip.vue';
import type { SeriesPoint } from '../domain/statistics';

const props = defineProps<{
  points: SeriesPoint[];
  label: string;
  changePct: number | null;
}>();

const W = 300;
const H = 84;
const PAD_T = 8;
const PAD_B = 6;

const geometry = computed(() => {
  const vals = props.points.map((p) => p.value);
  const maxPos = Math.max(0, ...vals);
  const maxNeg = Math.max(0, ...vals.map((v) => -v));
  const unit = (H - PAD_T - PAD_B) / (maxPos + maxNeg || 1);
  const zeroY = PAD_T + maxPos * unit;
  const n = props.points.length || 1;
  const slot = W / n;
  const barW = slot * 0.52;
  const bars = props.points.map((p, i) => {
    const h = Math.abs(p.value) * unit;
    return {
      month: p.month,
      partial: p.partial,
      negative: p.value < 0,
      x: i * slot + slot / 2 - barW / 2,
      w: barW,
      y: p.value >= 0 ? zeroY - h : zeroY,
      h: p.value === 0 ? 0 : Math.max(1.5, h),
    };
  });
  return { bars, zeroY, hasNegative: maxNeg > 0 };
});

const axisLabels = computed(() =>
  props.points.map((p) => ({ month: p.month, partial: p.partial, label: formatMonthShort(p.month) })),
);

const changeLabel = computed(() => formatMomChange(props.changePct));

const scrub = useChartScrub(() => props.points.length);

const revealed = useReveal(() => props.points.length > 0);

const selected = computed(() => {
  const i = scrub.selected.value;
  if (i === null) return null;
  const p = props.points[i];
  const b = geometry.value.bars[i];
  if (!p || !b) return null;
  const cx = b.x + b.w / 2;
  const topY = Math.min(b.y, geometry.value.zeroY);
  return { index: i, month: p.month, value: p.value, cx, topY, xPct: (cx / W) * 100, yPct: (topY / H) * 100 };
});
const tooltipText = computed(() =>
  selected.value ? `${formatMonthShortYear(selected.value.month)} · ${formatPesoRounded(selected.value.value)}` : '',
);
const ariaText = computed(() => tooltipText.value || props.label);
</script>

<template>
  <section class="month-bars" :aria-label="label">
    <div class="head">
      <span class="tag mono">{{ label }}</span>
      <span class="change mono">{{ changeLabel }}</span>
    </div>

    <div class="host" :class="{ revealed }">
      <svg
        class="plot"
        :viewBox="`0 0 ${W} ${H}`"
        preserveAspectRatio="none"
        role="slider"
        tabindex="0"
        :aria-label="label"
        :aria-valuemin="0"
        :aria-valuemax="Math.max(0, points.length - 1)"
        :aria-valuenow="scrub.valueNow.value"
        :aria-valuetext="ariaText"
        :class="{ active: scrub.selected.value !== null }"
        @pointerdown="scrub.onPointerDown"
        @pointermove="scrub.onPointerMove"
        @pointerup="scrub.onPointerUp"
        @pointercancel="scrub.onPointerUp"
        @keydown="scrub.onKeydown"
        @contextmenu.prevent
      >
        <line v-if="geometry.hasNegative" class="zero" :x1="0" :x2="W" :y1="geometry.zeroY" :y2="geometry.zeroY" />
        <line
          v-if="selected"
          class="marker"
          :x1="0"
          :x2="0"
          :y1="0"
          :y2="H"
          :style="{ transform: `translateX(${selected.cx}px)` }"
        />
        <rect
          v-for="(b, i) in geometry.bars"
          :key="b.month"
          :x="b.x"
          :y="b.y"
          :width="b.w"
          :height="b.h"
          rx="1.5"
          class="bar"
          :class="{ negative: b.negative, partial: b.partial, selected: selected?.index === i }"
          :style="{ '--stagger': `${i * 35}ms` }"
        />
      </svg>

      <ChartTooltip
        :visible="selected !== null"
        :x-pct="selected?.xPct ?? 0"
        :y-pct="selected?.yPct ?? 0"
      >
        {{ tooltipText }}
      </ChartTooltip>
    </div>

    <div class="axis">
      <span v-for="a in axisLabels" :key="a.month" class="mono" :class="{ now: a.partial }">{{ a.label }}</span>
    </div>
  </section>
</template>

<style scoped>
.month-bars {
  padding: 0;
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}
.tag {
  font-size: var(--text-xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-textDim);
}
.change {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-textDim);
}
.host {
  position: relative;
  margin-top: 8px;
  opacity: 0;
  transition: opacity var(--dur-reveal) var(--ease-standard);
}
.host.revealed {
  opacity: 1;
}
.plot {
  width: 100%;
  height: 84px;
  touch-action: none;
  cursor: pointer;
  border-radius: 6px;
  outline: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  transition: filter var(--dur-press) var(--ease-standard);
}
.plot.active {
  filter: brightness(1.02);
}
.plot:focus-visible {
  box-shadow: 0 0 0 2px var(--color-primary);
}
.marker {
  stroke: var(--color-primary);
  stroke-width: 1;
  stroke-dasharray: 2 2;
  opacity: 0.5;
  vector-effect: non-scaling-stroke;
  transition: transform var(--dur-move) var(--ease-standard);
}
.bar {
  fill: var(--color-primary);
  transform: scaleY(0);
  transform-box: fill-box;
  transform-origin: bottom;
  transition:
    transform var(--dur-reveal) var(--ease-standard) var(--stagger, 0ms),
    fill var(--dur-move) var(--ease-standard);
}
.host.revealed .bar {
  transform: scaleY(1);
}
.bar.selected {
  fill: var(--color-accent);
}
.bar.negative {
  fill: var(--color-danger);
  transform-origin: top;
}
.bar.selected.negative {
  fill: var(--color-accent);
}
.bar.partial {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1.4;
  stroke-dasharray: 2.5 2.5;
  vector-effect: non-scaling-stroke;
}
.bar.partial.negative {
  stroke: var(--color-danger);
}
.bar.partial.selected {
  stroke: var(--color-accent);
}
.zero {
  stroke: var(--color-border);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}
.axis {
  display: flex;
  margin-top: 6px;
}
.axis span {
  flex: 1;
  text-align: center;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
.axis span.now {
  color: var(--color-text);
  font-weight: 700;
}

@media (prefers-reduced-motion: reduce) {
  .host {
    transition-duration: 120ms;
  }

  .plot {
    transition-duration: 120ms;
  }

  .marker {
    transition: none;
  }

  .bar {
    transform: scaleY(1);
    transition-property: fill;
    transition-duration: 120ms;
    transition-delay: 0ms;
  }
}
</style>
