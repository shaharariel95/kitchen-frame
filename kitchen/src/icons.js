// Fridge-magnet weather icons: bold strokes, flat colours, drawn inline (no emoji, no files).
const SUN = '#FFB400';
const CLOUD = '#8FA3C2';
const CLOUD_LIGHT = '#FFFFFF';
const INK = 'currentColor'; // outlines follow the text colour, so they flip with --ink at night
const RAIN = '#2E7DD7';
const BOLT = '#FFCF4A';

const svg = (inner) =>
  '<svg viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';

const sun = (cx, cy, r, ray) => {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const x1 = (cx + Math.cos(a) * (r + 3)).toFixed(1), y1 = (cy + Math.sin(a) * (r + 3)).toFixed(1);
    const x2 = (cx + Math.cos(a) * (r + ray)).toFixed(1), y2 = (cy + Math.sin(a) * (r + ray)).toFixed(1);
    rays += `<path d="M${x1} ${y1}L${x2} ${y2}"/>`;
  }
  return `<g class="i-rays" stroke="${SUN}" stroke-width="3.5">${rays}</g><circle class="i-warm" cx="${cx}" cy="${cy}" r="${r}" fill="${SUN}" stroke="${INK}" stroke-width="2.5"/>`;
};
const moon = (cx, cy) =>
  `<path class="i-warm" d="M${cx + 6} ${cy - 13}A13 13 0 1 0 ${cx + 13} ${cy + 6}A10 10 0 0 1 ${cx + 6} ${cy - 13}Z" fill="${BOLT}" stroke="${INK}" stroke-width="2.5"/>`;
const cloud = (dy = 0, fill = CLOUD_LIGHT) =>
  `<path d="M14 ${37 + dy}a7 7 0 0 1-.8-13.9A10 10 0 0 1 32.5 ${21 + dy}a8 8 0 0 1 1.5 16Z" fill="${fill}" stroke="${INK}" stroke-width="2.5"/>`;
const drops = (n, y = 41) => {
  const xs = n === 2 ? [19, 29] : [15, 24, 33];
  return xs.map((x) => `<path class="i-drop" d="M${x} ${y}l-2 5" stroke="${RAIN}" stroke-width="3.5"/>`).join('');
};
const flakes = () =>
  [16, 25, 34].map((x) => `<circle cx="${x}" cy="44" r="2.2" fill="${CLOUD_LIGHT}" stroke="${INK}" stroke-width="1.8"/>`).join('');
const fog = () =>
  `<g stroke="${CLOUD}" stroke-width="3.5"><path d="M9 20h30M13 28h26M9 36h30"/></g>`;
const bolt = () =>
  `<path class="i-warm" d="M26 31l-6 8h5l-3 7 9-10h-5l3-5Z" fill="${BOLT}" stroke="${INK}" stroke-width="2"/>`;

function group(code) {
  if (code === 0) return 'clear';
  if (code <= 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if (code >= 61 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'showers';
  if (code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'cloudy';
}

export function iconFor(code, isDay) {
  switch (group(code)) {
    case 'clear':
      return svg(isDay ? sun(24, 24, 9, 8) : moon(22, 24));
    case 'partly':
      return svg((isDay ? sun(17, 17, 7, 6) : moon(16, 16)) + cloud(2));
    case 'cloudy':
      return svg(`<g transform="translate(-4 -6) scale(.9)">${cloud(0, CLOUD)}</g>` + cloud(2));
    case 'fog':
      return svg(fog());
    case 'drizzle':
      return svg(cloud(-3) + drops(2, 38));
    case 'rain':
      return svg(cloud(-3) + drops(3, 38));
    case 'showers':
      return svg((isDay ? sun(34, 12, 5, 4) : '') + cloud(-3) + drops(3, 38));
    case 'snow':
      return svg(cloud(-3) + flakes());
    case 'thunder':
      return svg(cloud(-5, CLOUD) + bolt());
    default:
      return svg(cloud());
  }
}

// Small sun for the sunrise/sunset markers in the hourly row.
export const SUN_SMALL_SVG = svg(sun(24, 24, 8, 7));

export const UMBRELLA_SVG = svg(
  `<path d="M6 25a18 18 0 0 1 36 0Z" fill="${RAIN}" stroke="${INK}" stroke-width="2.5"/>` +
  `<path d="M24 25v13a4 4 0 0 1-8 0" stroke="${INK}" stroke-width="3"/>`
);

// The connection problem notes: Wi-Fi, globe and cloud strokes, each crossed out corner to corner.
const stroke = (inner) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  inner + '<path d="M3.5 3.5l17 17"/></svg>';
export const PROBLEM_SVG = {
  wifi: stroke('<path d="M2 8.8a15 15 0 0 1 20 0M5.5 12.3a10 10 0 0 1 13 0M9 15.8a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1.3" fill="currentColor" stroke="none"/>'),
  net: stroke('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.3 3 14.7 0 18M12 3c-3 3.3-3 14.7 0 18"/>'),
  cloud: stroke('<path d="M7 18.5h10a4 4 0 0 0 .7-7.9A6 6 0 0 0 6.4 10 4.3 4.3 0 0 0 7 18.5z"/>'),
};

// The favourite heart (recipe card and photos): outline, filled when on.
export const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C1 8.4 3.2 5 6.6 5c2.1 0 3.7 1.2 4.6 2.6l.8 1.2.8-1.2C13.7 6.2 15.3 5 17.4 5 20.8 5 23 8.4 21.6 11.7 19.5 16.4 12 21 12 21z"/></svg>';
