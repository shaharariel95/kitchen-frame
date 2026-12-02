import '@fontsource/fredoka/latin-400.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/fredoka/hebrew-400.css';
import '@fontsource/fredoka/hebrew-600.css';
import '@fontsource/fredoka/hebrew-700.css';
import '@fontsource/playpen-sans-hebrew/latin-400.css';
import '@fontsource/playpen-sans-hebrew/latin-600.css';
import '@fontsource/playpen-sans-hebrew/hebrew-400.css';
import '@fontsource/playpen-sans-hebrew/hebrew-600.css';
import './styles/tokens.css';
import './styles/fridge.css';
import { formatClock, formatHebrewDate } from './time.js';
import { startWeather } from './ui/weather-view.js';
import { createPhotoDeck } from './photos.js';
import { startPhotos } from './ui/photo-view.js';
import { loadSettings } from './settings.js';
import recipes from './recipes.js';
import { createTicks } from './ticks.js';
import { startRecipes } from './ui/recipe-view.js';
import { startSettings } from './ui/settings-view.js';

const GEAR_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="3.2"/>' +
  '<path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>';

// Dev only: forward ?fake=... from the page URL to the fake API (e.g. ?fake=down).
const FAKE = import.meta.env.DEV ? new URLSearchParams(location.search).get('fake') : null;
const apiFetch = (url) => window.fetch(FAKE ? `${url}${url.includes('?') ? '&' : '?'}fake=${encodeURIComponent(FAKE)}` : url);

export function mount(root, now = new Date()) {
  root.innerHTML =
    '<div class="handle"></div>' +
    `<div id="clock">${formatClock(now)}<span class="date">${formatHebrewDate(now)}</span></div>` +
    '<div id="weather"></div>' +
    '<div id="sticky" hidden></div>' +
    '<div id="recipe"></div>' +
    '<div id="photo"><div class="pin"></div><div class="frame"></div><div class="caption"></div></div>' +
    `<button id="gear" type="button" aria-label="הגדרות">${GEAR_SVG}</button>` +
    '<div id="overlay" hidden></div>';
  startWeather(root.querySelector('#weather'), root.querySelector('#sticky'), { fetch: apiFetch });
  const ticks = createTicks({ now: () => new Date(), nightEnd: () => loadSettings().nightEnd });
  ticks.resetIfNewDay(); // before the first render; Task 10 calls it on every clock tick
  startRecipes(root.querySelector('#recipe'), root.querySelector('#overlay'), { recipes, ticks });
  startPhotos(root.querySelector('#photo'), { deck: createPhotoDeck({ fetch: apiFetch }), settings: loadSettings() });
  startSettings(root.querySelector('#gear'), root.querySelector('#overlay'));
  return { ticks };
}

mount(document.getElementById('app'));
