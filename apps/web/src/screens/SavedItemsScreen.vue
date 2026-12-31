<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import BackButton from '../components/BackButton.vue';
import CloseButton from '../components/CloseButton.vue';
import CategoryIcon from '../components/CategoryIcon.vue';
import { suggestedPrice } from '../domain/savedItems';
import { formatPesoSpaced } from '../utils/money';
import SavedItemSheet from '../components/SavedItemSheet.vue';
import type { SavedItem } from '../db/repositories/types';

const store = useLedgerStore();

const editing = ref<SavedItem | 'new' | null>(null);
const saving = ref(false);

const categoryMap = computed(() => new Map(store.categories.map((c) => [c.id, c])));

const itemRows = computed(() =>
  store.savedItems.map((item) => {
    const cat = item.category_id === null ? null : categoryMap.value.get(item.category_id) ?? null;
    const showUsual = item.last_price !== null && item.last_price !== item.usual_price;
    return {
      item,
      icon: cat?.icon ?? 'bookmark',
      categoryLabel: cat?.name ?? 'Uncategorized',
      priceLabel: formatPesoSpaced(suggestedPrice(item)),
      usualLabel: showUsual ? formatPesoSpaced(item.usual_price) : null,
    };
  }),
);

async function onSave(item: SavedItem): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  try {
    await store.saveSavedItem(item);
    editing.value = null;
  } finally {
    saving.value = false;
  }
}

async function onRemove(id: string): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  try {
    await store.deleteSavedItem(id);
    editing.value = null;
  } finally {
    saving.value = false;
  }
}

onMounted(() => store.ensureLoaded());
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/more" label="Back to More" />
      <h1 class="title">Saved items</h1>
      <CloseButton />
    </header>

    <p class="lede">
      Your quick-log library. Start typing in the log sheet's note field to autofill price,
      category, and transaction type.
    </p>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Library ({{ store.savedItems.length }})</h2>
      </div>

      <div v-if="itemRows.length > 0" class="ui-card-flush">
        <ul class="items ui-divider-list">
          <li v-for="row in itemRows" :key="row.item.id">
            <button type="button" class="item" @click="editing = row.item">
              <span class="lead">
                <span class="ui-icon-circle"><CategoryIcon :name="row.icon" :size="18" /></span>
                <span class="left">
                  <span class="name">{{ row.item.name }}</span>
                  <span class="meta">
                    <template v-if="row.item.description">{{ row.item.description }} · </template>
                    {{ row.categoryLabel }} · used <span class="mono">{{ row.item.use_count }}×</span>
                  </span>
                </span>
              </span>
              <span class="right">
                <span class="price amount">{{ row.priceLabel }}</span>
                <span v-if="row.usualLabel" class="usual mono">
                  usually {{ row.usualLabel }}
                </span>
              </span>
            </button>
          </li>
        </ul>
      </div>

      <p v-else class="empty ui-card">
        No saved items yet. Add frequent purchases here, or check “Save to Saved Items” when
        logging.
      </p>
    </section>

    <button type="button" class="new-btn" @click="editing = 'new'">New item</button>

    <Transition name="sheet">
      <SavedItemSheet
        v-if="editing !== null"
        :key="editing === 'new' ? 'new' : editing.id"
        :item="editing === 'new' ? null : editing"
        :busy="saving"
        @save="onSave"
        @remove="onRemove"
        @close="editing = null"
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

.lede {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--color-textDim);
}

.item {
  width: 100%;
  min-height: 64px;
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--color-text);
  text-align: left;
  transition: opacity var(--dur-press) var(--ease-standard);
}

.item:active {
  opacity: 0.72;
}

.lead {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.left {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.name {
  font-size: var(--text-md);
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex: none;
}

.price {
  font-size: var(--text-md);
  font-weight: 800;
  color: var(--color-accentText);
}

.usual {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.empty {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--color-textDim);
}

.new-btn {
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
</style>
