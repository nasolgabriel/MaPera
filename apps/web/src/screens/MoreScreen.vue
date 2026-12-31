<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { exportTransactionsCsvFile } from '../backup/fileTransfer';
import { openExternalUrl } from '../utils/externalLink';
import BrandMark from '../components/BrandMark.vue';
import CategoryIcon from '../components/CategoryIcon.vue';
import SelectSheet, { type SelectOption } from '../components/SelectSheet.vue';
import { PLUS_HOLD_OPTIONS, type PlusHoldAction, type PlusStyle } from '../navigation/navSettings';
import { useLedgerStore } from '../stores/ledger';
import { useNavStore } from '../stores/nav';
import { useOnboardingStore } from '../stores/onboarding';
import { useThemeStore } from '../stores/theme';
import type { ThemePreference } from '../theme/tokens';

const PRIVACY_POLICY_URL = 'https://mapera-privacy.vercel.app';

const store = useLedgerStore();
const nav = useNavStore();
const onboarding = useOnboardingStore();
const theme = useThemeStore();
const csvNotice = ref<string | null>(null);
const pickingHoldShortcut = ref(false);

const THEMES: Array<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const PLUS_STYLES: Array<{ value: PlusStyle; label: string }> = [
  { value: 'gold', label: 'Gold' },
  { value: 'navy', label: 'Navy' },
];

const holdOptions = computed<SelectOption[]>(() =>
  PLUS_HOLD_OPTIONS.map((o) => ({
    value: o.id,
    label: o.label,
    subtitle: o.subtitle,
  })),
);

function onSelectHoldAction(value: string): void {
  nav.setPlusHoldAction(value as PlusHoldAction);
}

async function exportCsv(): Promise<void> {
  csvNotice.value = null;
  try {
    const csv = await store.exportTransactionsCsv();
    const stamp = store.today || new Date().toISOString().slice(0, 10);
    const { notice } = await exportTransactionsCsvFile(csv, stamp);
    csvNotice.value = notice;
  } catch {
    csvNotice.value = 'Could not export CSV.';
  }
}

function openPrivacyPolicy(event: MouseEvent): Promise<void> {
  return openExternalUrl(event, PRIVACY_POLICY_URL);
}
</script><template>
  <main class="screen">
    <div class="more-brand">
      <BrandMark :size="36" shape="squircle" />
      <div class="more-brand-copy">
        <h1 class="title">MaPera</h1>
        <span class="more-brand-sub">Offline personal finance</span>
      </div>
    </div>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Money &amp; Setup</h2>
      </div>
      <nav class="ui-card-flush ui-divider-list" aria-label="Money and setup">
        <RouterLink class="row" to="/accounts">
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="wallet" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Accounts</span>
              <span class="row-sub">Balances, colors, and credit cards</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </RouterLink>

        <RouterLink class="row" to="/caps">
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="sliders" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Budget caps</span>
              <span class="row-sub">Monthly category spending limits</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </RouterLink>

        <RouterLink class="row" to="/items">
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="bookmark" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Saved items library</span>
              <span class="row-sub">Quick-fill prices for frequent logs</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </RouterLink>
      </nav>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Everyday Tools</h2>
      </div>
      <nav class="ui-card-flush ui-divider-list" aria-label="Everyday tools">
        <RouterLink class="row" to="/discounts">
          <span class="row-lead">
            <span class="ui-icon-circle accent-badge"><CategoryIcon name="percent" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Fare discounts</span>
              <span class="row-sub">20% Student, Senior, and PWD fare calculator</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </RouterLink>
      </nav>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Appearance</h2>
      </div>
      <div class="ui-card theme-card">
        <span class="row-lead">
          <span class="ui-icon-circle"><CategoryIcon name="sun" :size="19" /></span>
          <span class="row-title">Theme</span>
        </span>
        <div class="theme-pills" role="group" aria-label="Theme">
          <button
            v-for="opt in THEMES"
            :key="opt.value"
            type="button"
            class="theme-pill"
            :class="{ active: theme.preference === opt.value }"
            :aria-pressed="theme.preference === opt.value"
            @click="theme.setPreference(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Navigation</h2>
      </div>
      <div class="ui-card-flush ui-divider-list">
        <div class="nav-row">
          <span class="row-lead">
            <span class="ui-icon-circle plus-preview" :class="nav.plusStyle">
              <CategoryIcon name="plus" :size="18" :stroke-width="2.5" />
            </span>
            <span class="row-title">+ Button style</span>
          </span>
          <div class="theme-pills" role="group" aria-label="Plus button style">
            <button
              v-for="opt in PLUS_STYLES"
              :key="opt.value"
              type="button"
              class="theme-pill"
              :class="{ active: nav.plusStyle === opt.value }"
              :aria-pressed="nav.plusStyle === opt.value"
              @click="nav.setPlusStyle(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <button
          type="button"
          class="row"
          aria-label="Choose hold shortcut"
          @click="pickingHoldShortcut = true"
        >
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon :name="nav.holdOption.icon" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">+ Hold shortcut</span>
              <span class="row-sub">Hold 350ms to open {{ nav.holdOption.label }}</span>
            </span>
          </span>
          <span class="shortcut-badge">{{ nav.holdOption.label }}</span>
        </button>
      </div>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Security &amp; Data</h2>
      </div>
      <nav class="ui-card-flush ui-divider-list" aria-label="Security and data">
        <RouterLink class="row" to="/lock">
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="shield" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">PIN &amp; biometric lock</span>
              <span class="row-sub">Protect app open and encrypt ledger</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </RouterLink>

        <RouterLink class="row" to="/backup">
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="database" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Backup &amp; restore</span>
              <span class="row-sub">Encrypted JSON backup and restore</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </RouterLink>

        <button type="button" class="row" @click="exportCsv">
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="download" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Export CSV</span>
              <span class="row-sub">Download transactions for spreadsheets</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </button>

        <button type="button" class="row" data-tour-id="more-replay" @click="onboarding.startTour()">
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="sparkles" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">App guide</span>
              <span class="row-sub">Replay the app tour</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </button>
      </nav>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Support</h2>
      </div>
      <nav class="ui-card-flush ui-divider-list" aria-label="Support">
        <RouterLink class="row" to="/support">
          <span class="row-lead">
            <span class="ui-icon-circle accent-badge"><CategoryIcon name="coffee" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Buy me a coffee</span>
              <span class="row-sub">MariBank (QR Ph) &amp; PayPal</span>
            </span>
          </span>
          <CategoryIcon name="arrow-right" :size="17" class="chevron" />
        </RouterLink>

        <a
          :href="PRIVACY_POLICY_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="row"
          @click="openPrivacyPolicy"
        >
          <span class="row-lead">
            <span class="ui-icon-circle"><CategoryIcon name="shield" :size="19" /></span>
            <span class="row-copy">
              <span class="row-title">Privacy policy</span>
              <span class="row-sub">Offline-only, no data collected</span>
            </span>
          </span>
          <CategoryIcon name="external-link" :size="17" class="chevron" />
        </a>
      </nav>
    </section>

    <p v-if="csvNotice !== null" class="notice">{{ csvNotice }}</p>

    <Transition name="sheet">
      <SelectSheet
        v-if="pickingHoldShortcut"
        :model-value="nav.plusHoldAction"
        :options="holdOptions"
        title="+ Hold shortcut"
        @update:model-value="onSelectHoldAction"
        @close="pickingHoldShortcut = false"
      />
    </Transition>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 14px 16px calc(128px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.more-brand {
  display: flex;
  align-items: center;
  gap: 11px;
}

.more-brand-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.more-brand-sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
  font-weight: 600;
}

.title {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.row {
  width: 100%;
  min-height: 64px;
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--color-text);
  text-align: left;
  text-decoration: none;
  transition: opacity var(--dur-press) var(--ease-standard);
}

.row:active {
  opacity: 0.72;
}

.row-lead {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.accent-badge {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

.row-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.row-title {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.row-sub {
  font-size: var(--text-sm);
  color: var(--color-textDim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.theme-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px 16px;
}

.theme-pills {
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
}

.theme-pill {
  min-height: 36px;
  min-width: 0;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  color: var(--color-textDim);
  font-size: var(--text-sm);
  font-weight: 700;
}

.theme-pill.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.nav-row {
  width: 100%;
  min-height: 64px;
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.plus-preview.gold {
  background: var(--color-accent);
  color: var(--color-onAccent);
}

.plus-preview.navy {
  background: #1B2844;
  color: #FFC93E;
  border: 1.5px solid rgba(255, 201, 62, 0.45);
}

.shortcut-badge {
  flex: none;
  padding: 5px 11px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 700;
  white-space: nowrap;
}

.chevron {
  flex: none;
  color: var(--color-textDim);
}

.notice {
  margin: 0;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--surface-card);
  font-size: var(--text-sm);
  color: var(--color-text);
}
</style>
