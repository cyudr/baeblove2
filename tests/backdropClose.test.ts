import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backdropClose } from '../src/utils/backdropClose';

class Input {
  type = 'text';
  value = '';
  blur = vi.fn();
}

describe('backdropClose', () => {
  const inside = {} as EventTarget;
  const backdrop = { contains: () => true } as unknown as EventTarget;
  const close = vi.fn();
  const doc = { activeElement: null as unknown };
  beforeEach(() => {
    vi.stubGlobal('HTMLInputElement', Input);
    vi.stubGlobal('HTMLTextAreaElement', class {});
    vi.stubGlobal('document', doc);
    doc.activeElement = null;
    close.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  const tap = (from: EventTarget, to: EventTarget, pointerType = 'touch') => {
    const props = backdropClose(close);
    props.onPointerDown?.({ target: from, currentTarget: backdrop, pointerType } as never);
    props.onClick?.({ target: to, currentTarget: backdrop } as never);
  };

  it('closes on a tap beside the pop-up, not on one inside it', () => {
    tap(inside, inside);
    expect(close).not.toHaveBeenCalled();
    tap(backdrop, backdrop);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('stays open when a press began inside the pop-up', () => {
    tap(inside, backdrop, 'mouse');
    expect(close).not.toHaveBeenCalled();
  });

  it('puts the keyboard away first while a filled-in field is being typed in', () => {
    const field = new Input();
    field.value = 'half a note';
    doc.activeElement = field;
    tap(backdrop, backdrop);
    expect(field.blur).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    doc.activeElement = null;
    tap(backdrop, backdrop);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('every pop-up', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
      f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith('.tsx') ? [join(dir, f.name)] : []
    );

  it('closes on a tap beside it', () => {
    const without: string[] = [];
    for (const file of files('src')) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (!/className="fixed inset-0 [^"]*bae-overlay/.test(line)) return;
        // The backdrop's own handler, or a full-size close button right under it.
        const start = lines.slice(i, i + 14).join('\n');
        const panel = start.indexOf('bae-panel');
        const backdrop = panel < 0 ? start : start.slice(0, panel);
        if (!/backdropClose\(|onClick=/.test(backdrop)) without.push(`${file}:${i + 1}`);
      });
    }
    expect(without).toEqual([]);
  });
});
