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
        <p class="meta">Effective December 24, 2026</p>
      </div>

      <div class="body">
        <p class="summary">
          Your financial records stay on this device. MaPera does not collect, transmit, sell, or share your data.
        </p>

        <section class="section">
          <h3 class="heading">Data collection</h3>
          <p>
            MaPera collects no data. It has no accounts, no servers, no analytics, no ads, and no tracking SDKs. The
            Android app does not request the <span class="mono">INTERNET</span> permission.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">Local storage</h3>
          <p>
            Your accounts, transactions, budgets, goals, dues, and preferences live in a local SQLite database
            (encrypted with SQLCipher when App Lock is on) and local app storage. Android cloud backups and
            device-to-device transfers are disabled.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">PIN and biometrics</h3>
          <p>
            MaPera saves a salted PBKDF2-SHA256 verifier instead of your raw PIN. Android handles biometric unlock.
            MaPera does not read or store your biometric data.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">Backups and exports</h3>
          <p>
            You can export JSON backups (plain or AES-GCM encrypted) and CSV files. MaPera shares them through your
            device share sheet when you tap Export.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">Tips and external links</h3>
          <p>
            The Buy me a coffee screen shows static QR codes and a PayPal.Me link that opens in your browser. MaPera
            does not process payments or receive your banking details.
          </p>
        </section>

        <section class="section">
          <h3 class="heading">Deleting your data</h3>
          <p>
            Delete records in the app, clear MaPera's storage in Android Settings, or uninstall the app.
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
  background: #ffffff;
  color: #000000;
  border: 1px solid #000000;
}

.head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 10px;
  border-bottom: 1px solid #000000;
}

.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
  color: #000000;
}

.meta {
  margin: 0;
  font-size: var(--text-xs);
  color: #000000;
}

.body {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-right: 2px;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: #000000;
}

.summary {
  margin: 0;
  font-weight: 600;
  color: #000000;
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
  color: #000000;
}

.section p {
  margin: 0;
  color: #000000;
}

.close {
  width: 100%;
  min-height: 44px;
  border-radius: var(--radius-tile);
  background: #000000;
  color: #ffffff;
  font-size: var(--text-base);
  font-weight: 700;
}
</style>
