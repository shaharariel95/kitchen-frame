// Vite dev-server plugin: mimics the kiosk's /api/* so the page can be developed in a browser.
//   ?fake=down      -> /api/weather and /api/rain answer 503 {"error":"unavailable"}
//   ?fake=norain    -> only /api/rain answers 503 (the page must look as it did before rain amounts)
//   ?fake=storm     -> thunder this hour and the next
//   ?fake=maybe     -> today a 33–43% chance around noon, and only 1 of 5 forecasts wet
//   ?fake=calm      -> today and tomorrow dry, no rain in any forecast
//   ?fake=nophotos  -> /api/photos gives an empty list, reason "empty"
//   ?fake=nowifi    -> Wi-Fi on but not connected; the weather answers 503 (no cache)
//   ?fake=wifioff   -> Wi-Fi switched off; the weather answers its cache from 3 hours ago
//   ?fake=nointernet -> Wi-Fi up, no internet; the weather answers its cache from 3 hours ago
//   ?fake=noweather -> internet fine, the weather service fails; cache from 3 hours ago
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(dir, 'fixtures');
const photoDir = path.join(fixtures, 'photos');

const PHOTOS = [
  { id: '0a1b2c3d4e5f6071', file: 'landscape.png', yearAgo: true }, // "on this day" in dev
  { id: '1b2c3d4e5f607182', file: 'portrait.png' },
  { id: '2c3d4e5f60718293', file: 'square.png' },
];

function send(res, status, type, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}
const json = (res, status, obj) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(obj));

const p2 = (n) => String(n).padStart(2, '0');
const dayKey = (t) => `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
const MODELS = ['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless', 'meteofrance_seamless', 'ukmo_seamless'];

// Hours of `block` on the given days: calls fn(i, hour) for each.
function eachHour(block, days, fn) {
  block.time.forEach((t, i) => { if (days.includes(t.slice(0, 10))) fn(i, Number(t.slice(11, 13))); });
}

function weatherFor(fake) {
  const body = JSON.parse(fs.readFileSync(path.join(fixtures, 'weather.json'), 'utf8'));
  body.fetchedAt = Date.now();
  const h = body.forecast.hourly;
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 86400000));
  if (fake === 'calm' || fake === 'maybe') {
    eachHour(h, [today, tomorrow], (i, hour) => {
      h.precipitation_probability[i] = fake === 'maybe' && hour >= 11 && hour <= 14 ? [0, 43, 33, 38][hour - 11] || 20 : 5;
      h.weather_code[i] = fake === 'maybe' && hour === 14 ? 51 : fake === 'maybe' && hour >= 11 && hour <= 13 ? 3 : 2;
      h.wind_gusts_10m[i] = 20;
    });
    const d = body.forecast.daily;
    d.time.forEach((t, i) => { if (t === today || t === tomorrow) { d.precipitation_probability_max[i] = fake === 'maybe' && t === today ? 43 : 5; d.weather_code[i] = 2; } });
  }
  return body;
}

// The five-forecast rain fixture (4–10 December), shifted so its first day is today.
function rainFor(fake) {
  const body = JSON.parse(fs.readFileSync(path.join(fixtures, 'rain.json'), 'utf8'));
  const today = dayKey(new Date());
  const shift = (s) => {
    const d = new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
    const base = new Date(2026, 11, 4);
    const now = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)));
    return dayKey(new Date(now.getTime() + (d - base))) + s.slice(10);
  };
  body.hourly.time = body.hourly.time.map(shift);
  body.daily.time = body.daily.time.map(shift);
  const tomorrow = dayKey(new Date(Date.now() + 86400000));
  if (fake === 'calm' || fake === 'maybe') {
    eachHour(body.hourly, [today, tomorrow], (i, hour) => {
      MODELS.forEach((m, k) => {
        const wet = fake === 'maybe' && k === 4 && hour >= 11 && hour <= 14;
        if (body.hourly[`precipitation_${m}`][i] !== null) body.hourly[`precipitation_${m}`][i] = wet ? 0.6 : 0;
      });
    });
    body.daily.time.forEach((t, i) => {
      if (t !== today && t !== tomorrow) return;
      MODELS.forEach((m, k) => { body.daily[`precipitation_sum_${m}`][i] = fake === 'maybe' && t === today && k === 4 ? 2.4 : 0; });
    });
  }
  return { fetchedAt: Date.now(), stale: false, forecast: body };
}

const OFFLINE = {
  nowifi: { wifi: 'disconnected', internet: false, error: 'dns' },
  wifioff: { wifi: 'off', internet: false, error: 'dns' },
  nointernet: { wifi: 'connected', internet: false, error: 'timeout' },
  noweather: { wifi: 'connected', internet: true, error: 'http-503' },
};
const CACHE_AGE_MS = 3 * 3600 * 1000;

// The kiosk's /api/status for the ?fake switch.
function statusFor(fake) {
  const off = OFFLINE[fake];
  if (!off) {
    return { wifi: 'connected', internet: true, weather: { okAt: Date.now(), error: null } };
  }
  return { wifi: off.wifi, internet: off.internet, weather: { okAt: fake === 'nowifi' ? null : Date.now() - CACHE_AGE_MS, error: off.error } };
}

// A cached answer, as the kiosk gives it when the fetch fails.
function stale(body) {
  return { ...body, fetchedAt: Date.now() - CACHE_AGE_MS, stale: true };
}

export function fakeApi() {
  return {
    name: 'kitchen-fake-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        const url = new URL(req.url, 'http://localhost');
        const fake = url.searchParams.get('fake');

        // The kiosk's backlight: logged so the dev check can see what the page asks for.
        if (url.pathname === '/api/screen') {
          const level = url.searchParams.get('brightness');
          console.log('[screen]', level !== null ? `brightness=${level}` : `state=${url.searchParams.get('state')}`);
          return json(res, 200, level !== null ? { brightness: Number(level) } : { screen: url.searchParams.get('state') });
        }
        if (url.pathname === '/api/status') {
          return json(res, 200, statusFor(fake));
        }
        if (url.pathname === '/api/photos') {
          const photos = fake === 'nophotos'
            ? []
            : PHOTOS.map((p) => {
              const t = new Date();
              const taken = p.yearAgo ? new Date(t.getFullYear() - 1, t.getMonth(), t.getDate(), 12).getTime() : 0;
              return { id: p.id, mtime: Math.floor(fs.statSync(path.join(photoDir, p.file)).mtimeMs), taken };
            });
          return json(res, 200, { photos, scanned: Date.now(), reason: photos.length ? null : 'empty' });
        }

        const m = url.pathname.match(/^\/api\/photo\/([0-9a-f]{16})$/);
        if (m) {
          const p = PHOTOS.find((x) => x.id === m[1]);
          if (!p) return json(res, 404, { error: 'not-found' });
          return send(res, 200, 'image/png', fs.readFileSync(path.join(photoDir, p.file)));
        }

        if (url.pathname === '/api/weather' || url.pathname === '/api/rain') {
          const lat = Number(url.searchParams.get('lat'));
          const lon = Number(url.searchParams.get('lon'));
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180
              || !url.searchParams.has('lat') || !url.searchParams.has('lon')) {
            return json(res, 400, { error: 'bad-location' });
          }
          if (fake === 'down' || fake === 'nowifi') return json(res, 503, { error: 'unavailable' });
          if (url.pathname === '/api/rain') {
            if (fake === 'norain') return json(res, 503, { error: 'unavailable' });
            return json(res, 200, OFFLINE[fake] ? stale(rainFor(fake)) : rainFor(fake));
          }
          if (OFFLINE[fake]) {
            return json(res, 200, stale(weatherFor(fake)));
          }
          const body = weatherFor(fake);
          // ?fake=storm: thunder this hour and the next, gusts up to 65 km/h.
          if (fake === 'storm') {
            const h = body.forecast.hourly;
            const local = (t) => `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}T${p2(t.getHours())}:00`;
            [0, 1].forEach((k, n) => {
              const i = h.time.indexOf(local(new Date(Date.now() + k * 3600000)));
              if (i < 0) return;
              h.weather_code[i] = 95;
              h.precipitation_probability[i] = 90;
              h.wind_gusts_10m[i] = n ? 58 : 65;
            });
          }
          return json(res, 200, body);
        }

        return json(res, 404, { error: 'not-found' });
      });
    },
  };
}
