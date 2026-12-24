import { computed, ref, type Ref } from 'vue';

export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function nearestIndex(clientX: number, rect: { left: number; width: number }, n: number): number {
  if (n <= 1) return 0;
  if (rect.width <= 0) return 0;
  const fraction = (clientX - rect.left) / rect.width;
  const idx = Math.round(fraction * (n - 1));
  return Math.min(n - 1, Math.max(0, idx));
}

export interface ChartScrub {
  selected: Ref<number | null>;
  valueNow: Ref<number>;
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onKeydown: (e: KeyboardEvent) => void;
  clear: () => void;
}

export function useChartScrub(count: () => number): ChartScrub {
  const selected = ref<number | null>(null);
  let scrubbing = false;

  function pick(e: PointerEvent): void {
    const el = e.currentTarget as Element | null;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    selected.value = nearestIndex(e.clientX, rect, count());
  }

  function onPointerDown(e: PointerEvent): void {
    const n = count();
    if (n === 0) return;
    scrubbing = true;
    (e.currentTarget as Element)?.setPointerCapture?.(e.pointerId);
    pick(e);
  }
  function onPointerMove(e: PointerEvent): void {
    if (scrubbing) pick(e);
  }
  function onPointerUp(): void {
    scrubbing = false;
  }

  function step(delta: number): void {
    const n = count();
    if (n === 0) return;
    const from = selected.value ?? (delta > 0 ? -1 : n);
    selected.value = Math.min(n - 1, Math.max(0, from + delta));
  }

  function onKeydown(e: KeyboardEvent): void {
    const n = count();
    if (n === 0) return;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        step(1);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        step(-1);
        break;
      case 'Home':
        selected.value = 0;
        break;
      case 'End':
        selected.value = n - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  function clear(): void {
    selected.value = null;
    scrubbing = false;
  }

  const valueNow = computed(() => selected.value ?? 0);

  return { selected, valueNow, onPointerDown, onPointerMove, onPointerUp, onKeydown, clear };
}
