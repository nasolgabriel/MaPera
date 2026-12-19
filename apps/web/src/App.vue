<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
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
const transitionName = ref('route-fade');

const removeRouteGuard = router.beforeEach((to, from) => {
  if (from.matched.length === 0) {
    transitionName.value = 'route-fade';
    return;
  }
  if (to.name === 'log') {
    transitionName.value = 'route-sheet-up';
    return;
  }
  if (from.name === 'log') {
    transitionName.value = 'route-sheet-down';
    return;
  }
  if (parentRouteFor(to.name) !== null) {
    transitionName.value = 'route-push';
    return;
  }
  if (parentRouteFor(from.name) !== null) {
    transitionName.value = 'route-pop';
    return;
  }
  transitionName.value = 'route-fade';
});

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

onMounted(() => {
  window.__maperaHandleBack = handleHardwareBack;
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('focus', onWake);
});
onBeforeUnmount(() => {
  removeRouteGuard();
  if (window.__maperaHandleBack === handleHardwareBack) {
    delete window.__maperaHandleBack;
  }
  document.removeEventListener('visibilitychange', onWake);
  window.removeEventListener('focus', onWake);
});
</script>

<template>
  <template v-if="!lock.locked">
    <RouterView v-slot="{ Component, route: viewRoute }">
      <Transition :name="transitionName" mode="out-in">
        <component :is="Component" v-if="Component" :key="viewRoute.path" />
      </Transition>
    </RouterView>
    <HubButton />
  </template>
  <Transition name="lock-fade">
    <LockOverlay v-if="lock.locked" />
  </Transition>
</template>
