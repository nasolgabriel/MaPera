<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLedgerStore } from './stores/ledger';
import { useLockStore } from './stores/lock';
import { dismissTopSheet } from './composables/useSheetGuard';
import { parentRouteFor } from './router/backMap';
import HubButton from './components/HubButton.vue';
import LockOverlay from './components/LockOverlay.vue';

declare global {
  interface Window {
    __maperaHandleBack?: () => boolean;
  }
}

const store = useLedgerStore();
const lock = useLockStore();
const route = useRoute();
const router = useRouter();

lock.hydrate();

function handleHardwareBack(): boolean {
  if (lock.locked) return false;
  if (dismissTopSheet()) return true;
  const parent = parentRouteFor(route.name);
  if (parent === null) return false;
  void router.push(parent);
  return true;
}

function onWake(): void {
  if (document.visibilityState !== 'visible') {
    lock.noteHidden();
    return;
  }
  lock.noteVisible();
  if (!lock.locked) store.refreshToday();
}

function onBlur(): void {
  lock.noteHidden();
}

onMounted(() => {
  window.__maperaHandleBack = handleHardwareBack;
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('focus', onWake);
  window.addEventListener('blur', onBlur);
});
onBeforeUnmount(() => {
  if (window.__maperaHandleBack === handleHardwareBack) {
    delete window.__maperaHandleBack;
  }
  document.removeEventListener('visibilitychange', onWake);
  window.removeEventListener('focus', onWake);
  window.removeEventListener('blur', onBlur);
});
</script>

<template>
  <template v-if="!lock.locked">
    <RouterView />
    <HubButton />
  </template>
  <LockOverlay v-if="lock.locked" />
</template>
