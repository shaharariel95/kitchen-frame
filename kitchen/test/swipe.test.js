// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { attachSwipe } from '../src/swipe.js';

function fire(el, type, x, y, id = 1, extra = {}) {
  const e = new Event(type, { bubbles: true });
  Object.assign(e, { clientX: x, clientY: y, pointerId: id, pointerType: 'touch', button: 0 }, extra);
  el.dispatchEvent(e);
}
const drag = (el, x0, y0, x1, y1, id = 1) => { fire(el, 'pointerdown', x0, y0, id); fire(el, 'pointerup', x1, y1, id); };

function setup() {
  const el = document.createElement('div');
  const h = { onLeft: vi.fn(), onRight: vi.fn() };
  const detach = attachSwipe(el, h);
  return { el, h, detach };
}

describe('swipe', () => {
  it('short or vertical moves ignored', () => {
    const { el, h } = setup();
    drag(el, 300, 300, 260, 300); // too short
    drag(el, 300, 300, 150, 380); // too much vertical drift
    drag(el, 300, 300, 300, 100); // vertical
    expect(h.onLeft).not.toHaveBeenCalled();
    expect(h.onRight).not.toHaveBeenCalled();
  });

  it('left calls onLeft, right calls onRight', () => {
    const { el, h } = setup();
    drag(el, 300, 300, 200, 310);
    expect(h.onLeft).toHaveBeenCalledTimes(1);
    expect(h.onRight).not.toHaveBeenCalled();
    drag(el, 200, 300, 320, 290);
    expect(h.onRight).toHaveBeenCalledTimes(1);
  });

  it('works with the mouse; ignores other buttons', () => {
    const { el, h } = setup();
    fire(el, 'pointerdown', 300, 300, 1, { pointerType: 'mouse' });
    fire(el, 'pointerup', 200, 300, 1, { pointerType: 'mouse' });
    expect(h.onLeft).toHaveBeenCalledTimes(1);
    fire(el, 'pointerdown', 300, 300, 1, { pointerType: 'mouse', button: 2 });
    fire(el, 'pointerup', 200, 300, 1, { pointerType: 'mouse', button: 2 });
    expect(h.onLeft).toHaveBeenCalledTimes(1);
  });

  it('a second finger cancels the gesture', () => {
    const { el, h } = setup();
    fire(el, 'pointerdown', 300, 300, 1);
    fire(el, 'pointerdown', 400, 300, 2);
    fire(el, 'pointerup', 200, 300, 1);
    fire(el, 'pointerup', 300, 300, 2);
    expect(h.onLeft).not.toHaveBeenCalled();
    drag(el, 300, 300, 200, 300); // a fresh single swipe works again
    expect(h.onLeft).toHaveBeenCalledTimes(1);
  });

  it('detach stops listening', () => {
    const { el, h, detach } = setup();
    detach();
    drag(el, 300, 300, 200, 300);
    expect(h.onLeft).not.toHaveBeenCalled();
  });
});
