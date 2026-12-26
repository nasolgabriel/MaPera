import { ref } from 'vue';

export function useSwipeReveal(revealWidth = 88) {
  const openId = ref<string | null>(null);
  const dragId = ref<string | null>(null);
  const dragDx = ref(0);
  let startX = 0;
  let startY = 0;
  let axisLocked: 'none' | 'x' | 'y' = 'none';
  let dragged = false;

  function rowOffset(id: string): number {
    const base = openId.value === id ? -revealWidth : 0;
    const dx = dragId.value === id ? dragDx.value : 0;
    return Math.max(-revealWidth, Math.min(0, base + dx));
  }

  function onRowPointerDown(e: PointerEvent, id: string): void {
    dragId.value = id;
    dragDx.value = 0;
    startX = e.clientX;
    startY = e.clientY;
    axisLocked = 'none';
    dragged = false;
  }

  function onRowPointerMove(e: PointerEvent): void {
    if (dragId.value === null || axisLocked === 'y') return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (axisLocked === 'none') {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        axisLocked = 'y';
        dragId.value = null;
        dragDx.value = 0;
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        axisLocked = 'x';
        dragged = true;
        (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
      } else {
        return;
      }
    }
    dragDx.value = dx;
  }

  function resetRowDrag(): void {
    dragId.value = null;
    dragDx.value = 0;
    axisLocked = 'none';
  }

  function onRowPointerUp(id: string): void {
    if (dragId.value === null) return;
    if (axisLocked === 'x') {
      openId.value = rowOffset(id) < -revealWidth / 2 ? id : null;
    }
    resetRowDrag();
  }

  function consumeRowClick(onActivate: () => void): void {
    if (dragged) return;
    if (openId.value !== null) {
      openId.value = null;
      return;
    }
    onActivate();
  }

  return {
    openId,
    dragId,
    rowOffset,
    onRowPointerDown,
    onRowPointerMove,
    onRowPointerUp,
    resetRowDrag,
    consumeRowClick,
  };
}
