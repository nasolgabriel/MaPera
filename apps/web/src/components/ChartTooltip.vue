<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  xPct: number;
  yPct: number;
  visible: boolean;
}>();

const CLAMP = 16;
const leftPct = computed(() => Math.min(100 - CLAMP, Math.max(CLAMP, props.xPct)));
const caretPct = computed(() => Math.min(100, Math.max(0, props.xPct - leftPct.value + 50)));
</script>

<template>
  <div
    v-if="visible"
    class="tooltip"
    role="status"
    :style="{ left: `${leftPct}%`, top: `${yPct}%` }"
  >
    <div class="bubble mono"><slot /></div>
    <span class="caret" :style="{ left: `${caretPct}%` }"></span>
  </div>
</template>

<style scoped>
.tooltip {
  position: absolute;
  transform: translate(-50%, calc(-100% - 9px));
  pointer-events: none;
  z-index: 2;
  animation: tip-in 120ms ease;
  transition:
    left var(--dur-move) var(--ease-standard),
    top var(--dur-move) var(--ease-standard);
}
.bubble {
  min-width: 84px;
  white-space: nowrap;
  text-align: center;
  padding: 5px 8px;
  border-radius: 8px;
  background: var(--tooltip-bg);
  border: var(--tooltip-border);
  color: #e7ecf5;
  font-size: var(--text-xs);
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(16, 23, 37, 0.28);
}
.caret {
  position: absolute;
  bottom: -4px;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-top: 5px solid var(--tooltip-caret);
}
@keyframes tip-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tooltip {
    animation: none;
    transition: none;
  }
}
</style>
