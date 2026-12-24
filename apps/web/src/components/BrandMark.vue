<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: number;
    shape?: 'squircle' | 'circle' | 'bare';
  }>(),
  {
    size: 64,
    shape: 'squircle',
  },
);
</script>

<template>
  <svg
    class="brand-mark"
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
  >
    <rect
      v-if="shape === 'squircle'"
      x="3"
      y="3"
      width="58"
      height="58"
      rx="15"
      fill="#1E3A6E"
      stroke="#F6B51E"
      stroke-width="2.4"
    />
    <circle
      v-else-if="shape === 'circle'"
      cx="32"
      cy="32"
      r="29"
      fill="#1E3A6E"
      stroke="#F6B51E"
      stroke-width="2.8"
    />
    <!-- Opened back folio cover -->
    <rect
      x="12"
      y="15"
      width="40"
      height="34"
      rx="5.5"
      fill="#8FB2ED"
      fill-opacity="0.32"
    />
    <!-- Golden credit card emerging from top-left slot -->
    <rect x="15.5" y="13" width="23" height="17" rx="3" fill="#F6B51E" />
    <!-- Card EMV chip detail -->
    <rect
      x="19"
      y="17"
      width="5.5"
      height="4.2"
      rx="1"
      :fill="shape === 'bare' ? 'var(--surface-card, #1E3A6E)' : '#1E3A6E'"
    />
    <!-- Second card peeking on right -->
    <rect x="28" y="17" width="21" height="14" rx="3" fill="#8FB2ED" />
    <!-- Front card holder sleeve with curved thumb notch -->
    <path
      d="M12 25.5c0-1.4 1.1-2.5 2.5-2.5h8.2c1.2 0 2.2.7 2.8 1.8 1.3 2.3 3.7 3.7 6.5 3.7s5.2-1.4 6.5-3.7c.6-1.1 1.6-1.8 2.8-1.8h8.2c1.4 0 2.5 1.1 2.5 2.5V44c0 3-2.5 5.5-5.5 5.5h-29C14.5 49.5 12 47 12 44V25.5z"
      :fill="shape === 'bare' ? 'currentColor' : '#FCFCFD'"
    />
    <!-- Bottom card slot crease -->
    <path
      d="M18 41.5h28"
      :stroke="shape === 'bare' ? 'var(--surface-card, #1E3A6E)' : '#1E3A6E'"
      stroke-opacity="0.65"
      stroke-width="2.6"
      stroke-linecap="round"
    />
  </svg>
</template>

<style scoped>
.brand-mark {
  display: block;
  flex: none;
}
</style>
