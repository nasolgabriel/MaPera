<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import BackButton from '../components/BackButton.vue';
import CategoryIcon from '../components/CategoryIcon.vue';
import PinSheet from '../components/PinSheet.vue';
import { useLockStore } from '../stores/lock';
import { encryptionSupported } from '../db/drivers/capacitorDriver';
import { formatCooldown } from '../domain/lock';

type SheetMode = 'set' | 'verify' | 'change';

const lock = useLockStore();
const sheet = ref<SheetMode | null>(null);
const notice = ref<string | null>(null);

const sheetTitle = computed(() => {
  if (sheet.value === 'set') return 'Set a PIN';
  if (sheet.value === 'change') return 'Change PIN';
  return 'Turn off the lock';
});

const sheetError = computed(() =>
  lock.throttled
    ? `Too many attempts · try again in ${formatCooldown(lock.cooldownLeftMs)}`
    : lock.error,
);

const biometricNote = computed(() => {
  if (!encryptionSupported()) return 'Biometrics require the Android build';
  if (!lock.biometricAvailable) return 'No biometrics enrolled on this device';
  return lock.biometricLabel;
});

function open(mode: SheetMode): void {
  lock.clearError();
  notice.value = null;
  sheet.value = mode;
}

async function done(payload: { pin: string; oldPin: string | null }): Promise<void> {
  const mode = sheet.value;
  if (mode === null) return;

  if (mode === 'set') {
    if (await lock.enableLock(payload.pin)) {
      sheet.value = null;
      notice.value = 'Lock is on. Your ledger is now encrypted on this device.';
    }
    return;
  }

  if (mode === 'change') {
    if (payload.oldPin !== null && (await lock.changePin(payload.oldPin, payload.pin))) {
      sheet.value = null;
      notice.value = 'PIN changed.';
    }
    return;
  }

  if (await lock.disableLock(payload.pin)) {
    sheet.value = null;
    notice.value = 'Lock is off. The ledger stays encrypted on this device.';
  }
}

async function toggleBiometric(): Promise<void> {
  notice.value = null;
  const next = !lock.biometricEnabled;
  if (!(await lock.setBiometric(next))) {
    notice.value = 'Biometric check was cancelled.';
  }
}

onMounted(() => {
  void lock.refreshBiometry();
});
</script>

<template>
  <main class="screen">
    <div class="screen-head">
      <BackButton to="/more" label="Back to More" />
      <h1 class="title">PIN &amp; biometric lock</h1>
    </div>

    <p class="blurb">
      Requires your PIN on launch and after 30 seconds in the background. Turning it on also
      encrypts the SQLite ledger on your Android device.
    </p>

    <template v-if="!lock.enabled">
      <section class="ui-card status-off">
        <span class="ui-icon-circle"><CategoryIcon name="shield" :size="20" /></span>
        <div class="status-copy">
          <span class="status-title">App lock is off</span>
          <span class="status-sub">Set a 4-digit PIN to protect balances and transactions.</span>
        </div>
      </section>
      <button class="primary" type="button" :disabled="lock.busy" @click="open('set')">
        Turn on lock
      </button>
    </template>

    <template v-else>
      <section class="ui-group">
        <div class="ui-group-head">
          <h2 class="ui-group-title">Lock Controls</h2>
        </div>
        <div class="ui-card-flush ui-divider-list">
          <div class="row">
            <span class="row-title">Status</span>
            <span class="state-pill">Active</span>
          </div>

          <button class="row action" type="button" :disabled="lock.busy" @click="open('change')">
            <span class="row-title">Change PIN</span>
            <CategoryIcon name="arrow-right" :size="17" class="chevron" />
          </button>

          <button
            class="row action"
            type="button"
            :disabled="lock.busy || !lock.biometricAvailable"
            :aria-pressed="lock.biometricEnabled"
            @click="toggleBiometric"
          >
            <span class="stack">
              <span class="row-title">Unlock with biometrics</span>
              <span class="sub">{{ biometricNote }}</span>
            </span>
            <span class="switch" :class="{ on: lock.biometricEnabled }" aria-hidden="true">
              <span class="knob" />
            </span>
          </button>

          <button class="row action" type="button" @click="lock.lockNow()">
            <span class="row-title">Lock now</span>
            <CategoryIcon name="arrow-right" :size="17" class="chevron" />
          </button>
        </div>
      </section>

      <button class="danger" type="button" :disabled="lock.busy" @click="open('verify')">
        Turn off lock
      </button>
    </template>

    <p v-if="notice !== null" class="notice">{{ notice }}</p>

    <p v-if="!encryptionSupported()" class="notice warn">
      Browser preview: the PIN gate works, while SQLite file encryption runs on Android builds.
    </p>

    <Transition name="sheet">
      <PinSheet
        v-if="sheet !== null"
        :key="sheet"
        :mode="sheet"
        :title="sheetTitle"
        :busy="lock.busy || lock.throttled"
        :error="sheetError"
        @done="done"
        @close="sheet = null"
      />
    </Transition>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 12px 16px calc(108px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}

.blurb {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--color-textDim);
}

.status-off {
  display: flex;
  align-items: center;
  gap: 12px;
}

.status-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.status-title {
  font-size: var(--text-md);
  font-weight: 700;
}

.status-sub {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.row {
  min-height: 56px;
  padding: 10px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--color-text);
  font-size: var(--text-md);
  text-align: left;
  width: 100%;
}

.row-title {
  font-weight: 700;
}

.row:disabled {
  opacity: 0.55;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.state-pill {
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--surface-success-tint);
  color: var(--color-success);
  font-size: var(--text-xs);
  font-weight: 700;
}

.chevron {
  color: var(--color-textDim);
}

.switch {
  flex: none;
  width: 44px;
  height: 26px;
  border-radius: 13px;
  background: var(--color-border);
  padding: 3px;
  display: flex;
  transition: background-color var(--dur-press) var(--ease-standard);
}

.switch.on {
  background: var(--color-primary);
}

.knob {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #FFFFFF;
  transition: transform var(--dur-press) var(--ease-standard);
}

.switch.on .knob {
  transform: translateX(18px);
}

.primary {
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}

.danger {
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  border: 1.5px solid var(--color-danger);
  color: var(--color-danger);
  font-size: var(--text-base);
  font-weight: 700;
}

.notice {
  margin: 0;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--surface-card);
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-text);
}

.notice.warn {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

@media (prefers-reduced-motion: reduce) {
  .switch {
    transition: background-color 120ms ease;
  }
  .knob {
    transition: background 120ms ease;
  }
}
</style>
