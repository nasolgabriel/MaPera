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
  comparison: Array<number | null>;
  label: string;
  changePct: number | null;
}>();

const W = 300;
const H = 92;
const PAD_X = 8;
const PAD_T = 10;
const PAD_B = 6;

const scale = computed(() => {
  const vals = props.points.map((p) => p.value);
  const cmp = props.comparison.filter((v): v is number => v !== null);
  const max = Math.max(1, ...vals, ...cmp);
  const min = Math.min(0, ...vals, ...cmp);
  const span = max - min || 1;
  const n = props.points.length;
  const x = (i: number) => (n <= 1 ? W / 2 : PAD_X + (i * (W - 2 * PAD_X)) / (n - 1));
  const y = (v: number) => H - PAD_B - ((v - min) / span) * (H - PAD_T - PAD_B);
  return { x, y };
});

interface Dot { month: string; x: number; y: number; partial: boolean; }
const dots = computed<Dot[]>(() =>
  props.points.map((p, i) => ({
    month: p.month,
    x: scale.value.x(i),
    y: scale.value.y(p.value),
    partial: p.partial,
  })),
);

const completedDots = computed(() => dots.value.filter((d) => !d.partial));
const solidPath = computed(() => line(completedDots.value));
const partialPath = computed(() => {
  const partial = dots.value.find((d) => d.partial);
  if (!partial) return '';
  const last = completedDots.value[completedDots.value.length - 1];
  return last ? `M ${last.x} ${last.y} L ${partial.x} ${partial.y}` : '';
});
const comparisonPath = computed(() =>
  line(
    props.comparison
      .map((v, i) => (v === null ? null : { x: scale.value.x(i), y: scale.value.y(v) }))
      .filter((d): d is { x: number; y: number } => d !== null),
  ),
);

function line(ds: Array<{ x: number; y: number }>): string {
  if (ds.length === 0) return '';
  return ds.map((d, i) => `${i === 0 ? 'M' : 'L'} ${d.x} ${d.y}`).join(' ');
}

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
  const d = dots.value[i];
  if (!p || !d) return null;
  return { month: p.month, value: p.value, dx: d.x, dy: d.y, xPct: (d.x / W) * 100, yPct: (d.y / H) * 100 };
});
const tooltipText = computed(() =>
  selected.value ? `${formatMonthShortYear(selected.value.month)} · ${formatPesoRounded(selected.value.value)}` : '',
);
const ariaText = computed(() => tooltipText.value || props.label);
</script>

<template>
  <section class="line-chart" :aria-label="label">
    <div class="head">
      <span class="tag mono">{{ label }}</span>
      <span class="change mono" :class="{ up: (changePct ?? 0) > 0, down: (changePct ?? 0) < 0 }">
        {{ changeLabel }}
      </span>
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
        <line
          v-if="selected"
          class="marker"
          :x1="0"
          :x2="0"
          :y1="PAD_T"
          :y2="H - PAD_B"
          :style="{ transform: `translateX(${selected.dx}px)` }"
        />
        <path v-if="comparisonPath" class="cmp" :d="comparisonPath" />
        <path v-if="solidPath" class="main draw" :d="solidPath" />
        <path v-if="partialPath" class="main partial" :d="partialPath" />
        <circle
          v-for="d in dots"
          :key="d.month"
          :cx="d.x"
          :cy="d.y"
          :r="d.partial ? 3 : 2.4"
          class="dot"
          :class="{ hollow: d.partial }"
        />
        <circle
          v-if="selected"
          class="sel"
          :cx="0"
          :cy="0"
          r="4"
          :style="{ transform: `translate(${selected.dx}px, ${selected.dy}px)` }"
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
.line-chart {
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
.change.up {
  color: var(--color-accentText);
}
.change.down {
  color: var(--color-danger);
}
.host {
  position: relative;
  margin-top: 8px;
  opacity: 0;
  transform: translateY(6px);
  transition:
    opacity var(--dur-reveal) var(--ease-standard),
    transform var(--dur-reveal) var(--ease-standard);
}
.host.revealed {
  opacity: 1;
  transform: none;
}
.plot {
  width: 100%;
  height: 92px;
  overflow: visible;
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
.sel {
  fill: var(--color-surface);
  stroke: var(--color-primary);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
  transition: transform var(--dur-move) var(--ease-standard);
}
.draw {
  clip-path: inset(-4px calc(100% + 4px) -4px -4px);
  transition: clip-path var(--dur-reveal) var(--ease-standard);
}
.host.revealed .draw {
  clip-path: inset(-4px -4px -4px -4px);
}
.cmp {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1.4;
  stroke-dasharray: 3 3;
  opacity: 0.5;
  vector-effect: non-scaling-stroke;
}
.main {
  fill: none;
  stroke: var(--color-accent);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}
.main.partial {
  stroke-dasharray: 3 3;
}
.dot {
  fill: var(--color-accent);
}
.dot.hollow {
  fill: var(--color-surface);
  stroke: var(--color-accent);
  stroke-width: 1.6;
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
    transform: none;
    transition-property: opacity;
    transition-duration: 120ms;
  }

  .plot {
    transition-property: filter;
    transition-duration: 120ms;
  }

  .marker,
  .sel {
    transition: none;
  }

  .draw {
    clip-path: none;
    transition: none;
  }
}
</style>
