import { computed, onBeforeUnmount, onMounted, ref, type ComputedRef } from 'vue';

const openCount = ref(0);
const dismissStack: Array<() => void> = [];
let keydownBound = false;

function onGlobalKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && dismissTopSheet()) {
    e.preventDefault();
  }
}

function syncKeyListener(): void {
  if (typeof document === 'undefined') return;
  if (dismissStack.length > 0 && !keydownBound) {
    document.addEventListener('keydown', onGlobalKeydown);
    keydownBound = true;
  } else if (dismissStack.length === 0 && keydownBound) {
    document.removeEventListener('keydown', onGlobalKeydown);
    keydownBound = false;
  }
}

export const sheetOpen: ComputedRef<boolean> = computed(() => openCount.value > 0);

export function dismissTopSheet(): boolean {
  const top = dismissStack[dismissStack.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function registerDismiss(onDismiss: () => void): () => void {
  dismissStack.push(onDismiss);
  syncKeyListener();
  return () => {
    const idx = dismissStack.lastIndexOf(onDismiss);
    if (idx !== -1) dismissStack.splice(idx, 1);
    syncKeyListener();
  };
}

export function useSheetGuard(onDismiss?: () => void): void {
  let unregister: (() => void) | null = null;
  onMounted(() => {
    openCount.value += 1;
    if (onDismiss) unregister = registerDismiss(onDismiss);
  });
  onBeforeUnmount(() => {
    openCount.value = Math.max(0, openCount.value - 1);
    unregister?.();
    unregister = null;
  });
}
