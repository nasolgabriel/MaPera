<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import BackButton from '../components/BackButton.vue';
import CategoryIcon from '../components/CategoryIcon.vue';
import maribankQrUrl from '../assets/support/maribank-qr.png';
import paypalQrUrl from '../assets/support/paypal-qr.jpg';

type MethodId = 'maribank' | 'paypal';

interface PaymentMethod {
  id: MethodId;
  label: string;
  heading: string;
  subtitle: string;
  essenceColor: string;
  qrUrl: string;
  filename: string;
  mimeType: string;
  alt: string;
  externalUrl?: string;
  externalLabel?: string;
}

const METHODS: PaymentMethod[] = [
  {
    id: 'maribank',
    label: 'MariBank',
    heading: 'MariBank (QR Ph)',
    subtitle: 'Works with MariBank, GCash, Maya, and other PH banks.',
    essenceColor: '#E8641B',
    qrUrl: maribankQrUrl,
    filename: 'mapera-maribank-qr.png',
    mimeType: 'image/png',
    alt: 'MariBank InstaPay QR code for tipping MaPera',
  },
  {
    id: 'paypal',
    label: 'PayPal',
    heading: 'PayPal',
    subtitle: 'Scan the QR or open PayPal.Me.',
    essenceColor: '#7A3FD0',
    qrUrl: paypalQrUrl,
    filename: 'mapera-paypal-qr.jpg',
    mimeType: 'image/jpeg',
    alt: 'PayPal QR code for tipping MaPera',
    externalUrl: 'https://www.paypal.com/paypalme/GabrielNasol',
    externalLabel: 'Open PayPal.Me',
  },
];

const activeId = ref<MethodId>('maribank');
const saveState = ref<'idle' | 'saving' | 'saved' | 'shared' | 'error'>('idle');
const statusMessage = ref('');
let resetTimer: ReturnType<typeof setTimeout> | null = null;

const activeMethod = computed<PaymentMethod>(
  () => METHODS.find((m) => m.id === activeId.value) ?? METHODS[0]!,
);

const saveButtonLabel = computed(() => {
  switch (saveState.value) {
    case 'saving':
      return 'Saving...';
    case 'saved':
      return 'Saved';
    case 'shared':
      return 'Shared';
    case 'error':
      return 'Could not save';
    default:
      return 'Save QR';
  }
});

function clearResetTimer(): void {
  if (resetTimer !== null) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }
}

function selectMethod(id: MethodId): void {
  if (activeId.value === id) return;
  activeId.value = id;
  clearResetTimer();
  saveState.value = 'idle';
  statusMessage.value = '';
}

function scheduleReset(): void {
  clearResetTimer();
  resetTimer = setTimeout(() => {
    saveState.value = 'idle';
  }, 1800);
}

async function openExternal(event: MouseEvent, url: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  event.preventDefault();
  try {
    await Browser.open({ url });
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

async function saveQr(): Promise<void> {
  if (saveState.value === 'saving') return;
  const method = activeMethod.value;
  saveState.value = 'saving';
  statusMessage.value = '';

  try {
    const response = await fetch(method.qrUrl);
    if (!response.ok) throw new Error('QR fetch failed');
    const blob = await response.blob();

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof File !== 'undefined'
    ) {
      const file = new File([blob], method.filename, { type: method.mimeType });
      if (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `${method.label} QR` });
          saveState.value = 'shared';
          statusMessage.value = `${method.label} QR shared to save.`;
          scheduleReset();
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            saveState.value = 'idle';
            return;
          }
        }
      }
    }

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = method.filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    saveState.value = 'saved';
    statusMessage.value = `${method.label} QR downloaded.`;
    scheduleReset();
  } catch {
    saveState.value = 'error';
    statusMessage.value = `Could not save ${method.label} QR. Take a screenshot instead.`;
    scheduleReset();
  }
}

onBeforeUnmount(() => {
  clearResetTimer();
});
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/more" label="Back to More" />
      <h1 class="title">Buy me a coffee</h1>
    </header>

    <section class="hero">
      <span class="hero-icon" aria-hidden="true">
        <CategoryIcon name="coffee" :size="22" />
      </span>
      <div class="hero-copy">
        <h2 class="hero-title">Thanks for using MaPera</h2>
        <p class="hero-sub">I build MaPera on the side. If you find it useful, you can tip here.</p>
      </div>
    </section>

    <div class="segmented" role="tablist" aria-label="Payment method">
      <button
        v-for="m in METHODS"
        :key="m.id"
        :id="`tab-${m.id}`"
        type="button"
        role="tab"
        class="seg-btn"
        :class="{ active: activeId === m.id }"
        :aria-selected="activeId === m.id"
        :aria-controls="`panel-${m.id}`"
        @click="selectMethod(m.id)"
      >
        <span class="dot" :style="{ background: m.essenceColor }" aria-hidden="true" />
        <span>{{ m.label }}</span>
      </button>
    </div>

    <section
      :id="`panel-${activeMethod.id}`"
      :key="activeMethod.id"
      class="ui-card qr-card panel-enter"
      role="tabpanel"
      :aria-labelledby="`tab-${activeMethod.id}`"
    >
      <div class="qr-head">
        <h2 class="qr-title">{{ activeMethod.heading }}</h2>
        <p class="qr-sub">{{ activeMethod.subtitle }}</p>
      </div>

      <div class="qr-frame">
        <img :src="activeMethod.qrUrl" :alt="activeMethod.alt" class="qr-img" />
      </div>

      <div class="qr-actions">
        <a
          v-if="activeMethod.externalUrl"
          :href="activeMethod.externalUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="action-btn action-primary"
          @click="openExternal($event, activeMethod.externalUrl)"
        >
          <CategoryIcon name="external-link" :size="17" />
          <span>{{ activeMethod.externalLabel }}</span>
        </a>

        <button
          type="button"
          class="action-btn"
          :class="activeMethod.externalUrl ? 'action-secondary' : 'action-primary'"
          :disabled="saveState === 'saving'"
          @click="saveQr"
        >
          <CategoryIcon :name="saveState === 'saved' || saveState === 'shared' ? 'check' : 'download'" :size="17" />
          <span>{{ saveButtonLabel }}</span>
        </button>
      </div>
    </section>

    <p class="sr-only" aria-live="polite" aria-atomic="true">{{ statusMessage }}</p>

    <p class="disclaimer">
      Tips are optional. All app features stay free.
    </p>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 14px 16px calc(128px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.title {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
}

.hero {
  background: var(--hero-bg);
  border: var(--hero-border);
  border-radius: var(--radius-card);
  padding: 18px 16px;
  display: flex;
  align-items: center;
  gap: 14px;
  color: #F1F5FB;
}

.hero-icon {
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(246, 181, 30, 0.16);
  color: #F6B51E;
}

:root[data-theme='dark'] .hero-icon {
  color: #FFC93E;
}

.hero-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.hero-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  letter-spacing: -0.015em;
  line-height: 1.25;
}

.hero-sub {
  margin: 0;
  font-size: var(--text-sm);
  color: #A6B4CC;
  line-height: 1.45;
}

.segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
}

:root[data-theme='dark'] .segmented {
  border: 1px solid var(--color-border);
}

.seg-btn {
  min-height: 44px;
  min-width: 0;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-textDim);
  white-space: nowrap;
  transition:
    background-color var(--dur-move) var(--ease-standard),
    color var(--dur-move) var(--ease-standard);
}

.seg-btn.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
}

.qr-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  text-align: center;
}

.qr-head {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.qr-title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.qr-sub {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-textDim);
  line-height: 1.4;
}

/* Always crisp white behind QR codes so scanners work reliably in dark mode */
.qr-frame {
  width: 100%;
  max-width: 248px;
  aspect-ratio: 1 / 1;
  padding: 12px;
  border-radius: var(--radius-tile);
  background: #FFFFFF;
  display: flex;
  align-items: center;
  justify-content: center;
}

.qr-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.qr-actions {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.action-btn {
  width: 100%;
  min-height: 46px;
  padding: 0 16px;
  border-radius: var(--radius-tile);
  font-size: var(--text-base);
  font-weight: 700;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: opacity var(--dur-press) var(--ease-standard);
}

.action-primary {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.action-secondary {
  background: var(--surface-subtle);
  color: var(--color-primary);
}

.action-btn:active {
  opacity: 0.78;
}

.action-btn:disabled {
  opacity: 0.65;
  cursor: wait;
}

.disclaimer {
  margin: 0;
  padding: 0 12px;
  text-align: center;
  font-size: var(--text-xs);
  color: var(--color-textDim);
  line-height: 1.45;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@keyframes panel-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.panel-enter {
  animation: panel-in 190ms var(--ease-out-expo);
}

@media (prefers-reduced-motion: reduce) {
  .panel-enter {
    animation: none;
  }
}
</style>
