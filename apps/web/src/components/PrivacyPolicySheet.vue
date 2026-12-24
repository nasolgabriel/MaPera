<script setup lang="ts">
import { useSheetGuard } from '../composables/useSheetGuard';

const emit = defineEmits<{ close: [] }>();

useSheetGuard(() => emit('close'));
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel policy-sheet" role="dialog" aria-modal="true" aria-label="Privacy policy">
      <div class="head">
        <h2 class="title">Privacy policy</h2>
        <p class="meta">Effective December 24, 2026 · Offline-first</p>
      </div>

      <div class="body">
        <p class="summary">
          All of your financial data stays on this device. MaPera does not collect, transmit, sell, or share any
          personal or financial information.
        </p>

        <section class="section">
          <h3 class="heading">No data collection</h3>
          <p>
            MaPera requires no account, uses no remote servers, and includes no analytics, ads, or tracking SDKs. The
            Android app does not request the <span class="mono">INTERNET</span> permission.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">On-device storage</h3>
          <p>
            Accounts, transactions, budgets, goals, dues, and preferences are stored locally in SQLite (with optional
            SQLCipher encryption when App Lock is enabled) and local app storage. Android cloud backups and
            device-to-device transfers are disabled.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">PIN &amp; biometrics</h3>
          <p>
            Your PIN is never stored directly—only a salted PBKDF2-SHA256 verifier. Biometric unlock is handled
            entirely by Android; MaPera never accesses your biometric data.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">Backups &amp; exports</h3>
          <p>
            JSON backups (plain or AES-GCM encrypted) and CSV exports are created and shared only when you initiate them
            via your device share sheet.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">Optional tips &amp; external links</h3>
          <p>
            The Buy me a coffee screen displays static QR codes and an optional PayPal.Me link that opens in your
            external browser. MaPera does not process payments or receive payment details.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">Deleting your data</h3>
          <p>
            Remove records inside the app, clear MaPera's storage in Android Settings, or uninstall the app at any
            time.
          </p>
        </section>
      </div>

      <button type="button" class="close" @click="emit('close')">Close</button>
    </section>
  </div>
</template>

<style scoped>
.policy-sheet {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-height: 82vh;
}

.head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}

.meta {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.body {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-right: 2px;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-text);
}

.summary {
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--surface-subtle);
  font-weight: 600;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.heading {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-primary);
}

.section p {
  margin: 0;
  color: var(--color-textDim);
}

.close {
  width: 100%;
  min-height: 44px;
  border-radius: var(--radius-tile);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
</style>
