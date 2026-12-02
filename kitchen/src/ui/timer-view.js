// Kitchen timer: a round magnet next to the gear. Tap it to pick minutes; while running it shows
// the countdown (tap to cancel). When time is up the screen wakes, a card says so and it beeps
// until "עצרו" is tapped.
const PRESETS = [1, 3, 5, 10, 15, 20];
const TIMER_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
  '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/></svg>';

export function formatLeft(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function startTimer(magnetEl, overlayEl, { onAlarm = () => {}, now = () => Date.now() } = {}) {
  let endsAt = null;
  let tickId = null;
  let beepId = null;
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
    magnetEl.classList.toggle('running', endsAt !== null);
    magnetEl.classList.toggle('soon', endsAt !== null && endsAt - now() < 60 * 1000);
    magnetEl.innerHTML = endsAt === null ? TIMER_SVG : `<span>${formatLeft(endsAt - now())}</span>`;
  }

  function stopAlarm() {
    clearInterval(beepId);
    beepId = null;
    close();
  }

  function ring() {
    clearInterval(tickId);
    endsAt = null;
    showMagnet();
    onAlarm(); // wakes the screen
    overlayEl.innerHTML = '<div class="steps-card timer-card"><p class="timer-done">הזמן נגמר!</p>' +
      '<button class="next stop" type="button">עצרו</button></div>';
    overlayEl.querySelector('.stop').addEventListener('click', stopAlarm);
    overlayEl.hidden = false;
    if (audio) { beep(); beepId = setInterval(beep, 1200); }
    setTimeout(() => { if (beepId) clearInterval(beepId); beepId = null; }, 2 * 60 * 1000); // stop beeping after 2 min
  }

  function start(min, keepOverlay = false) {
    // Created inside the tap, so the WebView allows sound later.
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { audio = null; }
    endsAt = now() + min * 60 * 1000;
    if (!keepOverlay) close();
    showMagnet();
    clearInterval(tickId);
    tickId = setInterval(() => { if (now() >= endsAt) ring(); else showMagnet(); }, 1000);
  }

  function openPicker() {
    overlayEl.innerHTML = '<div class="steps-card timer-card"><button class="close" type="button">סגירה</button>' +
      '<p class="steps-title">טיימר</p><div class="timer-presets">' +
      PRESETS.map((m) => `<button class="preset" type="button" data-min="${m}">${m} דק׳</button>`).join('') +
      '</div></div>';
    overlayEl.querySelector('.close').addEventListener('click', close);
    overlayEl.querySelectorAll('.preset').forEach((b) => b.addEventListener('click', () => start(Number(b.dataset.min))));
    overlayEl.hidden = false;
  }

  function openCancel() {
    overlayEl.innerHTML = '<div class="steps-card timer-card"><p class="steps-title">הטיימר רץ</p>' +
      `<p class="timer-done">${formatLeft(endsAt - now())}</p><div class="steps-nav">` +
      '<button class="prev keep" type="button">ממשיכים</button><button class="next cancel" type="button">מבטלים</button></div></div>';
    overlayEl.querySelector('.keep').addEventListener('click', close);
    overlayEl.querySelector('.cancel').addEventListener('click', () => { clearInterval(tickId); endsAt = null; showMagnet(); close(); });
    overlayEl.hidden = false;
  }

  document.addEventListener('kitchen-timer', (e) => { if (e.detail > 0) start(e.detail, true); });
  magnetEl.addEventListener('click', () => {
    if (!overlayEl.hidden) return;
    if (endsAt === null) openPicker(); else openCancel();
  });
  showMagnet();
  return { start, isRunning: () => endsAt !== null };
}
