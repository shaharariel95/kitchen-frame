// One-finger horizontal swipe (touch, pen or mouse). Reports physical directions:
// onLeft = finger moved left, onRight = finger moved right.
// A second finger cancels the gesture: the kiosk owns two-finger holds.
export function attachSwipe(el, { onLeft, onRight }, { minDx = 60, maxDy = 50 } = {}) {
  const down = new Map(); // pointerId -> {x, y}
  let tracked = null;
  let cancelled = false;

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (down.size === 1) {
      tracked = e.pointerId;
      cancelled = false;
    } else {
      cancelled = true;
    }
  }

  function onUp(e) {
    const start = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (!start || cancelled || e.pointerId !== tracked) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) > maxDy || Math.abs(dx) < minDx) return;
    if (dx < 0) { if (onLeft) onLeft(); } else if (onRight) onRight();
  }

  function onCancel(e) {
    down.delete(e.pointerId);
    cancelled = true;
  }

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
    down.clear();
  };
}
