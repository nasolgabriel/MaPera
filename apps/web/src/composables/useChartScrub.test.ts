import { describe, it, expect, vi } from 'vitest';
import { nearestIndex, useChartScrub } from './useChartScrub';

const rect = (left: number, width: number) => ({ left, width });
const key = (k: string): KeyboardEvent => ({ key: k, preventDefault() {} }) as KeyboardEvent;

describe('nearestIndex — clientX → data index', () => {
  it('maps the ends and clamps beyond them', () => {
    expect(nearestIndex(0, rect(0, 500), 6)).toBe(0);
    expect(nearestIndex(500, rect(0, 500), 6)).toBe(5);
    expect(nearestIndex(-50, rect(0, 500), 6)).toBe(0);
    expect(nearestIndex(9999, rect(0, 500), 6)).toBe(5);
  });

  it('rounds to the nearest index and respects a non-zero offset', () => {
    expect(nearestIndex(100, rect(0, 400), 5)).toBe(1);
    expect(nearestIndex(190, rect(0, 400), 5)).toBe(2);
    expect(nearestIndex(120, rect(20, 400), 5)).toBe(1);
  });

  it('guards degenerate inputs (single point, zero width)', () => {
    expect(nearestIndex(123, rect(0, 400), 1)).toBe(0);
    expect(nearestIndex(123, rect(0, 0), 6)).toBe(0);
  });
});

describe('useChartScrub — keyboard stepping (the a11y + testable path)', () => {
  it('starts null, steps with arrows, and clamps at both ends', () => {
    const s = useChartScrub(() => 4);
    expect(s.selected.value).toBeNull();

    s.onKeydown(key('ArrowRight'));
    expect(s.selected.value).toBe(0);
    s.onKeydown(key('ArrowRight'));
    expect(s.selected.value).toBe(1);
    s.onKeydown(key('ArrowLeft'));
    expect(s.selected.value).toBe(0);
    s.onKeydown(key('ArrowLeft'));
    expect(s.selected.value).toBe(0);
  });

  it('Home/End jump to the ends; End on a fresh scrub selects the last', () => {
    const s = useChartScrub(() => 4);
    s.onKeydown(key('End'));
    expect(s.selected.value).toBe(3);
    s.onKeydown(key('ArrowRight'));
    expect(s.selected.value).toBe(3);
    s.onKeydown(key('Home'));
    expect(s.selected.value).toBe(0);
  });

  it('ArrowLeft from null selects the last (walking in from the right)', () => {
    const s = useChartScrub(() => 4);
    s.onKeydown(key('ArrowLeft'));
    expect(s.selected.value).toBe(3);
  });

  it('clear() resets the selection', () => {
    const s = useChartScrub(() => 4);
    s.onKeydown(key('Home'));
    s.clear();
    expect(s.selected.value).toBeNull();
  });

  it('ignores keys on an empty series', () => {
    const s = useChartScrub(() => 0);
    s.onKeydown(key('ArrowRight'));
    expect(s.selected.value).toBeNull();
  });

  it('caches bounding rect on pointerdown so pointermove scrubbing causes zero extra layout reads', () => {
    const s = useChartScrub(() => 6);
    const getRect = vi.fn(() => ({ left: 10, width: 500 }) as DOMRect);
    const target = {
      getBoundingClientRect: getRect,
      setPointerCapture: vi.fn(),
    };
    const ptrEvent = (clientX: number): PointerEvent =>
      ({ clientX, pointerId: 1, currentTarget: target }) as unknown as PointerEvent;

    s.onPointerDown(ptrEvent(10));
    expect(s.selected.value).toBe(0);
    expect(getRect).toHaveBeenCalledTimes(1);

    for (const x of [110, 210, 310, 410, 510]) {
      s.onPointerMove(ptrEvent(x));
    }
    expect(s.selected.value).toBe(5);
    expect(getRect).toHaveBeenCalledTimes(1);

    s.onPointerUp(ptrEvent(510));
    s.onPointerMove(ptrEvent(10));
    expect(s.selected.value).toBe(5);

    // Next scrub gesture re-measures once
    s.onPointerDown(ptrEvent(210));
    expect(getRect).toHaveBeenCalledTimes(2);
    expect(s.selected.value).toBe(2);
  });
});
