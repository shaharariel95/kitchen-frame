// Kitchen timers: a round magnet next to the gear. Up to two named timers run at once; the magnet
// shows the one ending first (with a small "2" when both run) and its name underneath. Tap it to
// add a timer or cancel one. When a timer ends the screen wakes, a card names it and it beeps until
// "עצרו" is tapped (or for 2 minutes at most); the other timer keeps running.
const PRESETS = [1, 3, 5, 10, 15, 20];
export const NAMES = ['בקבוק', 'שייק', 'ביצים', 'אחר'];
const MAX = 2;
const TIMER_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
  '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg>';

export function formatLeft(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// The alarm line for a timer's name.
export function doneText(name) {
  if (name === 'בקבוק') return 'הבקבוק מוכן!';
  if (name === 'שייק') return 'השייק מוכן!';
  if (name === 'ביצים') return 'הביצים מוכנות!';
  return 'הזמן נגמר!';
}

export function startTimer(magnetEl, overlayEl, { onAlarm = () => {}, now = () => Date.now() } = {}) {
  let timers = []; // [{ name, endsAt }], soonest first
  let tickId = null;
  let beepId = null;
  let beepStopId = null;
  let audio = null;

  const close = () => { overlayEl.hidden = true; overlayEl.innerHTML = ''; };

  function beep() {
    try {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.5);
      o.connect(g).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.5);
    } catch (e) { /* no audio: the card is still shown */ }
  }

  function showMagnet() {
    const first = timers[0];
    magnetEl.classList.toggle('running', !!first);
    magnetEl.classList.toggle('soon', !!first && first.endsAt - now() < 60 * 1000);
    magnetEl.dataset.label = first ? first.name : 'טיימר';
    magnetEl.innerHTML = first
      ? `<span>${formatLeft(first.endsAt - now())}</span>${timers.length > 1 ? `<i class="count">${timers.length}</i>` : ''}`
      : TIMER_SVG;
  }

  function stopBeeping() {
    clearInterval(beepId);
    clearTimeout(beepStopId);
    beepId = null;
  }

  function ring(t) {
    onAlarm(); // wakes the screen
    overlayEl.innerHTML = `<div class="steps-card timer-card"><p class="timer-done">${doneText(t.name)}</p>` +
      '<button class="next stop" type="button">עצרו</button></div>';
    overlayEl.querySelector('.stop').addEventListener('click', () => { stopBeeping(); close(); });
    overlayEl.hidden = false;
    if (audio) {
      stopBeeping();
      beep();
      beepId = setInterval(beep, 1200);
      beepStopId = setTimeout(stopBeeping, 2 * 60 * 1000); // stop beeping after 2 min
    }
  }

  function tick() {
    const t = now();
    const done = timers.filter((x) => t >= x.endsAt);
    timers = timers.filter((x) => t < x.endsAt);
    if (!timers.length) { clearInterval(tickId); tickId = null; }
    showMagnet();
    if (done.length) ring(done[done.length - 1]);
  }

  // Starts a timer; false when two already run.
  function start(min, name = 'אחר', keepOverlay = false) {
    if (timers.length >= MAX) return false;
    // Created inside the tap, so the WebView allows sound later.
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { audio = null; }
    timers = [...timers, { name, endsAt: now() + min * 60 * 1000 }].sort((a, b) => a.endsAt - b.endsAt);
    if (!keepOverlay) close();
    showMagnet();
    if (!tickId) tickId = setInterval(tick, 1000);
    return true;
  }

  function openPicker() {
    let name = NAMES[0];
    overlayEl.innerHTML = '<div class="steps-card timer-card"><button class="close" type="button">סגירה</button>' +
      '<p class="steps-title">טיימר</p>' +
      `<div class="timer-names">${NAMES.map((n) => `<button class="name" type="button" aria-pressed="${n === name}">${n}</button>`).join('')}</div>` +
      '<div class="timer-presets">' +
      PRESETS.map((m) => `<button class="preset" type="button" data-min="${m}">${m} דק׳</button>`).join('') +
      '</div></div>';
    overlayEl.querySelector('.close').addEventListener('click', close);
    const names = overlayEl.querySelectorAll('.name');
    names.forEach((b) => b.addEventListener('click', () => {
      name = b.textContent;
      names.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }));
    overlayEl.querySelectorAll('.preset').forEach((b) => b.addEventListener('click', () => start(Number(b.dataset.min), name)));
    overlayEl.hidden = false;
  }

  function openRunning() {
    overlayEl.innerHTML = '<div class="steps-card timer-card"><button class="close" type="button">סגירה</button>' +
      '<p class="steps-title">טיימרים</p><div class="timer-list">' +
      timers.map((x, i) => `<div class="timer-row"><span class="timer-name">${x.name}</span>` +
        `<b class="timer-left">${formatLeft(x.endsAt - now())}</b>` +
        `<button class="prev cancel" type="button" data-i="${i}">מבטלים</button></div>`).join('') +
      '</div>' + (timers.length < MAX ? '<button class="next add" type="button">טיימר נוסף</button>' : '') + '</div>';
    overlayEl.querySelector('.close').addEventListener('click', close);
    overlayEl.querySelectorAll('.cancel').forEach((b) => b.addEventListener('click', () => {
      timers.splice(Number(b.dataset.i), 1);
      if (!timers.length) { clearInterval(tickId); tickId = null; }
      showMagnet();
      if (timers.length) openRunning(); else close();
    }));
    const add = overlayEl.querySelector('.add');
    if (add) add.addEventListener('click', openPicker);
    overlayEl.hidden = false;
  }

  // From a recipe step: { min, name }. Cancelled (preventDefault) when two timers already run.
  document.addEventListener('kitchen-timer', (e) => {
    const d = e.detail || {};
    if (!(d.min > 0) || !start(d.min, d.name || 'אחר', true)) e.preventDefault();
  });
  magnetEl.addEventListener('click', () => {
    if (!overlayEl.hidden) return;
    if (timers.length) openRunning(); else openPicker();
  });
  showMagnet();
  return { start, isRunning: () => timers.length > 0 };
}
