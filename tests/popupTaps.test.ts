import { describe, expect, it } from 'vitest';
import { isDrag, TAP_SLOP_PX } from '../src/utils/popupScrollLock';
import { usesKeyboard } from '../src/utils/keyboardSettle';

const el = (tagName: string, type?: string) => ({ tagName, type }) as unknown as Element;

describe('taps in pop-ups', () => {
  it('does not take the wobble of a tap for a drag', () => {
    expect(isDrag(0, 0)).toBe(false);
    expect(isDrag(1, -2)).toBe(false);
    expect(isDrag(0, TAP_SLOP_PX)).toBe(false);
  });

  it('takes a real drag for a drag before a phone starts to scroll (10 px)', () => {
    expect(isDrag(0, 9)).toBe(true);
    expect(isDrag(-9, 0)).toBe(true);
  });
});

describe('usesKeyboard', () => {
  it('knows which fields keep the keyboard open', () => {
    expect(usesKeyboard(el('INPUT', 'number'))).toBe(true);
    expect(usesKeyboard(el('TEXTAREA'))).toBe(true);
    expect(usesKeyboard(el('INPUT', 'range'))).toBe(false);
    expect(usesKeyboard(el('BUTTON'))).toBe(false);
    expect(usesKeyboard(null)).toBe(false);
  });
});
