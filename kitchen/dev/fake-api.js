// Vite dev-server plugin: mimics the kiosk's /api/* so the page can be developed in a browser.
//   /api/weather?fake=down      -> 503 {"error":"unavailable"}
//   /api/photos?fake=nophotos   -> empty list, reason "empty"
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

        if (url.pathname === '/api/weather') {
          const lat = Number(url.searchParams.get('lat'));
          const lon = Number(url.searchParams.get('lon'));
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180
              || !url.searchParams.has('lat') || !url.searchParams.has('lon')) {
            return json(res, 400, { error: 'bad-location' });
          }
          if (fake === 'down') return json(res, 503, { error: 'unavailable' });
          const body = JSON.parse(fs.readFileSync(path.join(fixtures, 'weather.json'), 'utf8'));
          body.fetchedAt = Date.now();
          // ?fake=storm: thunder two and three hours from now, gusts up to 65 km/h.
          if (fake === 'storm') {
            const h = body.forecast.hourly;
            const p2 = (n) => String(n).padStart(2, '0');
            const local = (t) => `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}T${p2(t.getHours())}:00`;
            [2, 3].forEach((k, n) => {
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
