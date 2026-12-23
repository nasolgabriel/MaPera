<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import BackButton from '../components/BackButton.vue';
import { decryptBackupJson, encryptBackupJson, isEncryptedBackup } from '../backup/backupCrypto';
import { exportTextFile, readTextFile } from '../backup/fileTransfer';
import { parseBackupPayload, type BackupPayload, type BackupSummary } from '../domain/backup';
import { useLedgerStore } from '../stores/ledger';
import { useOnboardingStore } from '../stores/onboarding';

const route = useRoute();
const router = useRouter();
const store = useLedgerStore();
const onboarding = useOnboardingStore();

const fromOnboarding = computed(() => route.query.from === 'onboarding');

const encrypt = ref(true);
const exportPassphrase = ref('');
const exportConfirm = ref('');
const showExportPassphrase = ref(false);
const ackPlaintext = ref(false);
const exportBusy = ref(false);
const exportError = ref<string | null>(null);
const exportNotice = ref<string | null>(null);

const selectedFileName = ref<string | null>(null);
const rawImport = ref<string | null>(null);
const needsPassphrase = ref(false);
const importPassphrase = ref('');
const showImportPassphrase = ref(false);
const pendingPayload = ref<BackupPayload | null>(null);
const pendingSummary = ref<BackupSummary | null>(null);
const restoreBusy = ref(false);
const restoreError = ref<string | null>(null);
const restoreNotice = ref<string | null>(null);

const canExportBackup = computed(() => {
  if (exportBusy.value) return false;
  if (!encrypt.value) return ackPlaintext.value;
  return exportPassphrase.value.length >= 4 && exportPassphrase.value === exportConfirm.value;
});

function dateStamp(): string {
  return store.today || new Date().toISOString().slice(0, 10);
}

async function runBackupExport(): Promise<void> {
  exportError.value = null;
  exportNotice.value = null;
  if (!canExportBackup.value) return;

  exportBusy.value = true;
  try {
    const json = await store.exportBackupJson();
    const content = encrypt.value ? await encryptBackupJson(json, exportPassphrase.value) : json;
    const suffix = encrypt.value ? 'encrypted' : 'plain';
    const filename = `mapera-backup-${suffix}-${dateStamp()}.json`;
    const outcome = await exportTextFile(filename, content, 'application/json');
    exportNotice.value =
      outcome === 'shared'
        ? `Ready to save ${filename}.`
        : `Downloaded ${filename}.`;
    exportPassphrase.value = '';
    exportConfirm.value = '';
  } catch {
    exportError.value = 'Could not create backup file.';
  } finally {
    exportBusy.value = false;
  }
}

async function runCsvExport(): Promise<void> {
  exportError.value = null;
  exportNotice.value = null;
  exportBusy.value = true;
  try {
    const csv = await store.exportTransactionsCsv();
    const filename = `mapera-transactions-${dateStamp()}.csv`;
    const outcome = await exportTextFile(filename, csv, 'text/csv;charset=utf-8');
    exportNotice.value =
      outcome === 'shared'
        ? `Ready to save ${filename}.`
        : `Downloaded ${filename}.`;
  } catch {
    exportError.value = 'Could not export CSV.';
  } finally {
    exportBusy.value = false;
  }
}

function validatePlaintext(raw: string): void {
  const result = parseBackupPayload(raw);
  if (!result.ok) {
    restoreError.value = result.error;
    pendingPayload.value = null;
    pendingSummary.value = null;
    return;
  }
  pendingPayload.value = result.payload;
  pendingSummary.value = result.summary;
}

async function onFilePicked(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  restoreError.value = null;
  restoreNotice.value = null;
  pendingPayload.value = null;
  pendingSummary.value = null;
  importPassphrase.value = '';
  needsPassphrase.value = false;
  rawImport.value = null;
  selectedFileName.value = file?.name ?? null;
  if (!file) return;

  try {
    const raw = await readTextFile(file);
    rawImport.value = raw;
    if (isEncryptedBackup(raw)) {
      needsPassphrase.value = true;
      return;
    }
    validatePlaintext(raw);
  } catch {
    restoreError.value = 'Could not read selected file.';
  }
}

async function unlockEncryptedFile(): Promise<void> {
  if (rawImport.value === null) return;
  restoreError.value = null;
  restoreBusy.value = true;
  try {
    const plain = await decryptBackupJson(rawImport.value, importPassphrase.value);
    needsPassphrase.value = false;
    validatePlaintext(plain);
  } catch {
    restoreError.value = 'Wrong passphrase or damaged encrypted backup.';
  } finally {
    restoreBusy.value = false;
  }
}

async function confirmRestore(): Promise<void> {
  if (pendingPayload.value === null || restoreBusy.value) return;
  restoreBusy.value = true;
  restoreError.value = null;
  restoreNotice.value = null;
  try {
    await store.restoreBackup(pendingPayload.value);
    onboarding.markRestoreDone();
    restoreNotice.value = 'Ledger restored from backup.';
    pendingPayload.value = null;
    pendingSummary.value = null;
    rawImport.value = null;
    selectedFileName.value = null;
    importPassphrase.value = '';
    if (fromOnboarding.value) {
      void router.replace('/');
    }
  } catch {
    restoreError.value = 'Restore failed. Your current data is still intact.';
  } finally {
    restoreBusy.value = false;
  }
}
</script>

<template>
  <main class="screen">
    <div class="screen-head">
      <BackButton
        :to="fromOnboarding ? '/onboarding' : '/more'"
        :label="fromOnboarding ? 'Back to Onboarding' : 'Back to More'"
      />
      <h1 class="title">Backup &amp; export</h1>
    </div>

    <section class="card">
      <h2 class="card-title">Backup ledger (JSON)</h2>

      <button
        type="button"
        class="toggle-row"
        :aria-pressed="encrypt"
        @click="encrypt = !encrypt; ackPlaintext = false; exportError = null"
      >
        <span class="toggle-text">
          <span>Encrypt backup with passphrase</span>
          <span class="sub mono">AES-256-GCM · recommended</span>
        </span>
        <span class="switch" :class="{ on: encrypt }" aria-hidden="true">
          <span class="knob" />
        </span>
      </button>

      <template v-if="encrypt">
        <label class="field">
          <span class="label">Passphrase (4+ characters)</span>
          <div class="input-wrap">
            <input
              v-model="exportPassphrase"
              :type="showExportPassphrase ? 'text' : 'password'"
              class="input-inner"
              autocomplete="new-password"
              placeholder="Enter passphrase"
            />
            <button
              type="button"
              class="reveal-btn mono"
              :aria-pressed="showExportPassphrase"
              :aria-label="showExportPassphrase ? 'Hide passphrase' : 'Show passphrase'"
              @click="showExportPassphrase = !showExportPassphrase"
            >
              {{ showExportPassphrase ? 'Hide' : 'Show' }}
            </button>
          </div>
        </label>
        <label class="field">
          <span class="label">Confirm passphrase</span>
          <input
            v-model="exportConfirm"
            :type="showExportPassphrase ? 'text' : 'password'"
            class="input"
            autocomplete="new-password"
            placeholder="Repeat passphrase"
          />
        </label>
        <p
          v-if="exportConfirm.length > 0 && exportPassphrase !== exportConfirm"
          class="error mono"
          role="alert"
        >
          Passphrases do not match.
        </p>
      </template>

      <template v-else>
        <p class="warn mono">
          Warning: unencrypted JSON saves all accounts, balances, and transactions in plain text.
        </p>
        <label class="check-row">
          <input v-model="ackPlaintext" type="checkbox" class="checkbox" />
          <span>I understand this file is unencrypted</span>
        </label>
      </template>

      <button
        type="button"
        class="primary"
        :disabled="!canExportBackup"
        @click="runBackupExport"
      >
        {{ encrypt ? 'Export encrypted backup' : 'Export unencrypted JSON' }}
      </button>
    </section>

    <section class="card">
      <h2 class="card-title">Restore from backup</h2>
      <p class="blurb">
        Select a MaPera JSON backup. Restoring replaces all current data on this device.
      </p>

      <label class="file-btn">
        <input
          type="file"
          accept=".json,application/json"
          class="file-input"
          @change="onFilePicked"
        />
        <span>{{ selectedFileName ?? 'Choose backup file (.json)' }}</span>
      </label>

      <div v-if="needsPassphrase" class="unlock-box">
        <label class="field">
          <span class="label">Backup passphrase</span>
          <div class="input-wrap">
            <input
              v-model="importPassphrase"
              :type="showImportPassphrase ? 'text' : 'password'"
              class="input-inner"
              autocomplete="current-password"
              placeholder="Enter passphrase"
              @keyup.enter="unlockEncryptedFile"
            />
            <button
              type="button"
              class="reveal-btn mono"
              :aria-pressed="showImportPassphrase"
              :aria-label="showImportPassphrase ? 'Hide backup passphrase' : 'Show backup passphrase'"
              @click="showImportPassphrase = !showImportPassphrase"
            >
              {{ showImportPassphrase ? 'Hide' : 'Show' }}
            </button>
          </div>
        </label>
        <button
          type="button"
          class="primary"
          :disabled="restoreBusy || importPassphrase.length === 0"
          @click="unlockEncryptedFile"
        >
          Unlock backup
        </button>
      </div>

      <div v-if="pendingSummary !== null" class="summary">
        <p class="summary-head mono">Backup ready · {{ pendingSummary.exportedAt.slice(0, 10) }}</p>
        <p class="summary-counts mono">
          {{ pendingSummary.accounts }} accounts · {{ pendingSummary.transactions }} transactions ·
          {{ pendingSummary.goals }} goals · {{ pendingSummary.budgets }} budgets
        </p>
        <button
          type="button"
          class="danger"
          :disabled="restoreBusy"
          @click="confirmRestore"
        >
          Replace current ledger
        </button>
      </div>

      <p v-if="restoreError !== null" class="error mono" role="alert">{{ restoreError }}</p>
      <p v-if="restoreNotice !== null" class="notice mono" role="status" aria-live="polite">{{ restoreNotice }}</p>
    </section>

    <section class="card">
      <h2 class="card-title">Spreadsheet export (CSV)</h2>
      <p class="blurb">Exports all transactions with peso amounts for Excel or Google Sheets.</p>
      <button
        type="button"
        class="secondary"
        :disabled="exportBusy"
        @click="runCsvExport"
      >
        Export transactions (.csv)
      </button>
    </section>

    <p v-if="exportError !== null" class="error mono" role="alert">{{ exportError }}</p>
    <p v-if="exportNotice !== null" class="notice mono" role="status" aria-live="polite">{{ exportNotice }}</p>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 12px 16px calc(128px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: var(--radius-card);
  background: var(--surface-card);
  box-shadow: var(--shadow-card);
}
:root[data-theme='dark'] .card {
  border: 1px solid var(--color-border);
}
.card-title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 800;
}
.blurb {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-textDim);
}
.toggle-row {
  min-height: 48px;
  padding: 6px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
  font-size: var(--text-base);
  font-weight: 600;
}
.toggle-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sub {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-textDim);
}
.switch {
  flex: none;
  width: 40px;
  height: 24px;
  border-radius: 12px;
  background: var(--color-border);
  padding: 3px;
  display: flex;
}
.switch.on {
  background: var(--color-primary);
}
.knob {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--color-surface);
  transition: transform var(--dur-press) var(--ease-standard);
}
.switch.on .knob {
  transform: translateX(16px);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.label {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-textDim);
}
.input {
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-bg);
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
}
.input-wrap {
  min-height: 44px;
  display: flex;
  align-items: center;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-bg);
  padding-left: 10px;
}
.input-wrap:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-primary) 24%, transparent);
}
.input-inner {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
}
.input-inner:focus {
  outline: none;
}
.reveal-btn {
  flex: none;
  min-width: 48px;
  min-height: 44px;
  padding: 0 10px;
  font-size: 11px;
  font-weight: 700;
  color: var(--color-primary);
}
.check-row {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.checkbox {
  width: 20px;
  height: 20px;
  accent-color: var(--color-primary);
}
.warn {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-accent);
  font-size: 11px;
  line-height: 1.5;
  color: var(--color-accentText);
}
.file-btn {
  min-height: 44px;
  padding: 0 12px;
  border: 1px dashed var(--color-border);
  border-radius: 10px;
  display: flex;
  align-items: center;
  font-size: 12px;
  color: var(--color-text);
  cursor: pointer;
}
.file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.unlock-box,
.summary {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.summary {
  padding: 10px;
  border-radius: 10px;
  background: var(--color-muted);
}
.summary-head,
.summary-counts {
  margin: 0;
  font-size: 11px;
}
.summary-counts {
  color: var(--color-textDim);
}
.primary,
.secondary,
.danger {
  min-height: 44px;
  border-radius: 22px;
  font-size: 13px;
  font-weight: 700;
  padding: 0 16px;
  transition: transform var(--dur-press) var(--ease-standard);
}
.primary:active:not(:disabled),
.secondary:active:not(:disabled),
.danger:active:not(:disabled) {
  transform: scale(0.985);
}
.primary {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}
.primary:disabled,
.secondary:disabled,
.danger:disabled {
  opacity: 0.4;
}
.secondary {
  background: var(--color-muted);
  color: var(--color-text);
}
.danger {
  border: 1px solid var(--color-danger);
  color: var(--color-danger);
}
.error {
  margin: 0;
  font-size: 11px;
  color: var(--color-danger);
}
.notice {
  margin: 0;
  font-size: 11px;
  color: var(--color-success);
}
@media (prefers-reduced-motion: reduce) {
  .knob,
  .primary,
  .secondary,
  .danger {
    transition: none;
  }

  .primary:active:not(:disabled),
  .secondary:active:not(:disabled),
  .danger:active:not(:disabled) {
    transform: none;
  }
}
</style>
