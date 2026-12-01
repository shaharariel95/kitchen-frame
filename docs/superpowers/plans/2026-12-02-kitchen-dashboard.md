# Kitchen Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Hebrew, fridge-door-style kitchen dashboard (hourly weather, swipeable baby-smoothie recipes with ticks and step view, local photos, screensaver, night mode, settings) bundled into the Home HQ kiosk on the Classic10 Charm, with the kiosk serving photos and an HTTPS weather proxy locally.

**Architecture:** The page is a new plain-JS Vite app in `kitchen/`, bundled into the kiosk APK with `KIOSK_SITE` and served at `http://127.0.0.1:8765/`. The kiosk answers `/api/photos`, `/api/photo/<id>` and `/api/weather` inside its existing `shouldInterceptRequest` → `localAsset` path, using pure-Java classes (no `android.*` imports) so they run in host tests. Weather is fetched from Open-Meteo over HTTPS with the platform trust store plus a bundled ISRG Root X1.

**Tech Stack:** Java 8 source level (javac via `dashboard/kiosk/build.ps1`, no Gradle), Android 6 WebView 106; Vite + Vitest, plain JS/CSS; `@fontsource` packages for Fredoka and Playpen Sans Hebrew; Python 3 host-test runners like `dashboard/kiosk/test-navigation.py`.

**Spec:** `docs/superpowers/specs/2026-12-02-kitchen-dashboard-design.md`

## Global Constraints

- Branch `kitchen-dashboard` (based on `54e6b7c`); nothing is pushed.
- All UI text Hebrew, `dir="rtl"`, `lang="he"`. Screen 1280×800, density 160, landscape.
- Vite: `build.target: 'chrome106'`, `build.cssTarget: 'chrome61'` (WebView rejects 4/8-digit hex colours). No CDN fonts/scripts/images; everything bundled.
- Defaults: screensaver **15 min**, photo interval **2 min**, night **18:30–06:30**. Location Jerusalem **31.778, 35.234**, `Asia/Jerusalem`.
- Photo folder `/sdcard/Pictures/HomeHQ/` only; images = `.jpg/.jpeg/.png/.webp` case-insensitive.
- One-finger gestures only (kiosk owns the two-finger 1.5 s hold).
- No `android.*` imports in `TrustRoots`, `WeatherService`, `HttpsFetcher`, `PhotoStore`, `LocalApi`, `Json`.
- Never trust-all or disable hostname verification. No API keys in the page.
- Fridge-door look; avoid: identical rounded SaaS cards, cream+terracotta, middle-dot meta strings, arrows on buttons, emoji in the final UI. Text readable at 2–3 m.
- Don't break: two-finger menu, floating Back/Dashboard, boot nudge (`refreshAccessibilityServices`), offline screen, captive portal.
- Every install, permission grant or other write on the frame needs the owner's explicit OK first. Use `MSYS_NO_PATHCONV=1` for `adb` from Git Bash and Windows paths for APK files.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Weather unavailable at boot** (no Wi-Fi yet, no cache → kiosk answers 503): magnets show a placeholder, the page retries with backoff, never a permanent error. → Task 6 test `weather: 503 shows placeholders and schedules a retry`.
2. **Clock jumps from 1970 to the real time ~20 s after boot:** clock shows "—" until valid, then night mode and the morning tick reset re-evaluate; ticks made before the jump are not lost or wrongly kept. → Task 5 tests `isClockValid`, Task 8 test `ticks: clock jump from 1970 does not clear today's ticks`.
3. **Night window wraps midnight** (18:30–06:30), plus start == end and start > end edits from settings. → Task 5 tests `isNight` cases.
4. **Touch while the screensaver is showing** must only wake the screen, not tick an ingredient or flip a photo. → Task 10 test `idle: waking touch is swallowed`.
5. **Photos folder missing, empty, unreadable, or a photo deleted between list and fetch** → friendly empty polaroid, no error loop; 404 for the stale id and the page skips to the next. → Task 3 tests, Task 7 test `photos: 404 on a photo skips to the next`.

---

### Task 1: Kiosk trust roots and Java host-test runner

**Files:**
- Create: `dashboard/kiosk/res/raw/isrg_root_x1.pem` (from `https://letsencrypt.org/certs/isrgrootx1.pem`)
- Create: `dashboard/kiosk/src/com/wesbos/homehq/TrustRoots.java`
- Create: `dashboard/kiosk/test/KitchenApiTests.java`
- Create: `dashboard/kiosk/test-kitchen-api.py`

**Interfaces:**
- Produces: `TrustRoots.platformTrustManager() -> X509TrustManager`; `TrustRoots.withExtraRoot(X509TrustManager platform, InputStream pem) -> X509TrustManager` (accepts a chain if either the platform manager or a manager built from a KeyStore holding only the PEM's certificate accepts it; `getAcceptedIssuers` returns both); `TrustRoots.sha256Hex(X509Certificate) -> String` (lowercase hex, no separators); `TrustRoots.readCert(InputStream) -> X509Certificate`.
- Produces: `test-kitchen-api.py` compiles every listed pure-Java source plus `test/KitchenApiTests.java` with `javac --release 8` into a temp dir and runs `com.wesbos.homehq.KitchenApiTests`; exit code = test result. `KitchenApiTests.main` runs named checks printing `PASS <name>` and throws `AssertionError(name)` on failure. Later tasks add their sources and checks here.

- [ ] **Step 1: Write failing checks** `isrg root fingerprint` → `sha256Hex(readCert(new FileInputStream("res/raw/isrg_root_x1.pem")))` equals `96bcec06264976f37460779acf28c5a7cfe8a3c0aae11a8ffcee05c0bddf08c6`; `extra root trusted` → `withExtraRoot(platform, pem).getAcceptedIssuers()` contains a cert whose fingerprint is that value and has length > 1.
- [ ] **Step 2:** Run `cd dashboard/kiosk && python -I test-kitchen-api.py` → FAIL (TrustRoots missing).
- [ ] **Step 3:** Download the PEM, implement `TrustRoots` (CertificateFactory "X.509", KeyStore default type, TrustManagerFactory default algorithm). The expected fingerprint is ISRG Root X1's published SHA-256; if the downloaded file doesn't match, **stop and report** — never change the expected value to fit the file.
- [ ] **Step 4:** Run `python -I test-kitchen-api.py` → both PASS. Also `python -I test-navigation.py` and `python -I test-lifecycle.py` (from `dashboard/`) still pass.
- [ ] **Step 5: Commit** `Kiosk: bundled ISRG Root X1 trust roots + host test runner`.

### Task 2: Weather service with cache

**Files:**
- Create: `dashboard/kiosk/src/com/wesbos/homehq/WeatherService.java`, `HttpsFetcher.java`, `Json.java`
- Modify: `dashboard/kiosk/test/KitchenApiTests.java`, `dashboard/kiosk/test-kitchen-api.py` (source list)

**Interfaces:**
- Produces: `interface WeatherService.Fetcher { String get(String url) throws IOException; }`
- Produces: `new WeatherService(Fetcher fetcher, File cacheFile, java.util.function.LongSupplier nowMs)`; `WeatherService.Result get(double lat, double lon)` with `Result { int status; String json; }`; `static String forecastUrl(double lat, double lon)`; constant `REFRESH_MS = 30 * 60 * 1000L`.
- Produces: `new HttpsFetcher(javax.net.ssl.SSLSocketFactory)` implementing `Fetcher` (HttpsURLConnection, default hostname verifier, connect 10 s / read 15 s, non-200 → IOException).
- Produces: `Json.str(String) -> String` (quoted, escaped `"` `\` and control chars).
- Response JSON (status 200): `{"fetchedAt":<ms>,"stale":<bool>,"forecast":<raw Open-Meteo JSON>}`; no data at all → status 503 `{"error":"unavailable"}`; invalid lat/lon → status 400 `{"error":"bad-location"}`.

- [ ] **Step 1: Write failing checks:**
  - `weather url` → `forecastUrl(31.778, 35.234)` equals `https://api.open-meteo.com/v1/forecast?latitude=31.778&longitude=35.234&hourly=temperature_2m,precipitation_probability,weather_code,is_day&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FJerusalem&forecast_days=2` (Locale.ROOT, ≤3 decimals, no trailing zeros).
  - `weather fresh fetch` → fake fetcher returns `{"x":1}` at t=1000 → status 200, json contains `"fetchedAt":1000`, `"stale":false`, `"forecast":{"x":1}`; cache file written.
  - `weather cached within 30 min` → second `get` at t=1000+29 min makes no fetch call.
  - `weather refresh after 30 min` → at t=1000+31 min fetches again.
  - `weather failure serves stale` → fetcher throws after a good fetch → 200 with `"stale":true` and the old `fetchedAt`.
  - `weather cache survives restart` → new `WeatherService` on the same cache file with a throwing fetcher → 200 stale.
  - `weather nothing at all` → throwing fetcher, no cache → 503.
  - `weather bad location` → `get(91, 0)` and `get(NaN, 0)` → 400, no fetch.
  - `weather location change refetches` → different lat/lon within 30 min fetches.
- [ ] **Step 2:** Run `python -I test-kitchen-api.py` → new checks FAIL.
- [ ] **Step 3:** Implement. Cache file holds `lat`, `lon`, `fetchedAt`, raw forecast (format is the builder's call). `get` is `synchronized`.
- [ ] **Step 4:** Run → all PASS.
- [ ] **Step 5: Commit** `Kiosk: Open-Meteo weather service with 30-minute cache`.

### Task 3: Photo store

**Files:**
- Create: `dashboard/kiosk/src/com/wesbos/homehq/PhotoStore.java`
- Modify: `dashboard/kiosk/test/KitchenApiTests.java`, `test-kitchen-api.py`

**Interfaces:**
- Produces: `new PhotoStore(File dir)`; `PhotoStore.Scan scan()` with `Scan { List<Photo> photos; long scannedAt; String reason; }` (`reason` is `null`, `"missing"`, `"no-permission"` (dir exists, `listFiles()` returns null) or `"empty"`); `Photo { String id; File file; long mtime; String mime; }`; `Photo find(String id)` (looks in the last scan, rescans once if absent, returns null if still absent or the file no longer exists).
- `id` = first 16 lowercase hex chars of SHA-256 of `name + "|" + length + "|" + mtime`. Photos sorted by mtime descending.

- [ ] **Step 1: Write failing checks** (temp dirs): `photos filters images` (a.JPG, b.png, c.webp, d.jpeg kept; e.txt, .nomedia, .hidden.jpg, a subfolder ignored; mimes `image/jpeg`, `image/png`, `image/webp`); `photos missing dir` → empty, reason `missing`; `photos empty dir` → reason `empty`; `photos id stable and opaque` → same file gives same id twice, id matches `[0-9a-f]{16}`, contains no `/` or `.`; `photos find unknown` → `find("../../etc/hosts")` and `find("0000000000000000")` → null; `photos deleted after scan` → `find(id)` of a deleted file → null; `photos new file picked up` → file added after scan is returned by the next `scan()`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → all PASS.
- [ ] **Step 5: Commit** `Kiosk: photo store for /sdcard/Pictures/HomeHQ`.

### Task 4: Local API routing and kiosk wiring

**Files:**
- Create: `dashboard/kiosk/src/com/wesbos/homehq/LocalApi.java`
- Modify: `dashboard/kiosk/src/com/wesbos/homehq/MainActivity.java` (`localAsset`, field setup in `onCreate`, `DEFAULT_URL`)
- Modify: `dashboard/kiosk/AndroidManifest.xml` (add `READ_EXTERNAL_STORAGE`)
- Modify: `dashboard/kiosk/test/KitchenApiTests.java`, `test-kitchen-api.py`
- Modify: `dashboard/kiosk/README.md` (short "Kitchen dashboard" section: permission grant, photo folder, endpoints)

**Interfaces:**
- Consumes: `PhotoStore`, `WeatherService`, `Json` (Tasks 2–3).
- Produces: `new LocalApi(PhotoStore photos, WeatherService weather)`; `LocalApi.Response handle(String path, Map<String,String> query)` returning `null` when `path` does not start with `/api/`; `Response { int status; String mime; byte[] body; File file; }` (exactly one of `body`/`file` set).
  - `/api/photos` → 200 `application/json` `{"photos":[{"id":"…","mtime":…},…],"scanned":<ms>,"reason":<null|"missing"|"no-permission"|"empty">}`
  - `/api/photo/<id>` → 200 with `file` and the photo's mime, else 404
  - `/api/weather?lat=…&lon=…` → `WeatherService.get` status/json; missing or non-numeric params → 400
  - any other `/api/…` → 404 `{"error":"not-found"}`
- Produces (kiosk): `DEFAULT_URL = "http://127.0.0.1:8765/"`. API responses carry `Cache-Control: no-store`.

- [ ] **Step 1: Write failing checks** with a fake fetcher and temp photo dir: `api non-api path` → `handle("/index.html", {})` is null; `api photos json` → status 200, body parses as the shape above with 2 entries; `api photo bytes` → `file` equals the photo; `api photo unknown` → 404; `api weather passes through` → body equals `WeatherService.get` json; `api weather bad params` → `lat=abc` → 400; `api unknown route` → 404.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `LocalApi`. In `MainActivity`: build `PhotoStore(new File(Environment.getExternalStorageDirectory(), "Pictures/HomeHQ"))`, `WeatherService(new HttpsFetcher(sslFactory), new File(getFilesDir(), "weather.json"), System::currentTimeMillis)` where `sslFactory` comes from `TrustRoots.withExtraRoot(platformTrustManager(), getResources().openRawResource(R.raw.isrg_root_x1))`; in `localAsset`, after the host/port check and before the asset lookup, call `api.handle` and wrap a non-null result in `WebResourceResponse` (file → `FileInputStream`). Change `DEFAULT_URL`. Add the permission to the manifest.
- [ ] **Step 4:** Run `python -I test-kitchen-api.py`, `test-navigation.py`, `test-lifecycle.py` → all PASS. Build: `$env:JAVA_HOME="C:\Program Files\Java\jdk-18.0.2.1"; $env:PATH="$env:JAVA_HOME\bin;$env:PATH"; powershell -ExecutionPolicy Bypass -File dashboard\kiosk\build.ps1` → `Built kiosk\build\homehq.apk`; `aapt2 dump badging` shows `uses-permission: name='android.permission.READ_EXTERNAL_STORAGE'`.
- [ ] **Step 5: Commit** `Kiosk: local /api for photos and weather`.

### Task 5: Page scaffold, settings and time logic

**Files:**
- Create: `kitchen/package.json`, `kitchen/vite.config.js`, `kitchen/index.html`, `kitchen/.gitignore` (`node_modules`, `dist`)
- Create: `kitchen/src/main.js`, `kitchen/src/config.js`, `kitchen/src/settings.js`, `kitchen/src/time.js`, `kitchen/src/styles/tokens.css`, `kitchen/src/styles/fridge.css`
- Create: `kitchen/dev/fake-api.js` (Vite dev-server plugin serving `/api/*` from `kitchen/dev/fixtures/` — `weather.json` (a real captured Open-Meteo response for 31.778,35.234 wrapped as Task 2's response shape), `photos/` with 3 sample images of different aspect ratios)
- Test: `kitchen/test/settings.test.js`, `kitchen/test/time.test.js`

**Interfaces:**
- Produces: `config.js` exports `LOCATION = { name: 'ירושלים', lat: 31.778, lon: 35.234 }`, `DEFAULTS = { screensaverMin: 15, photoMin: 2, nightStart: '18:30', nightEnd: '06:30' }`.
- Produces: `settings.js`: `loadSettings(storage = localStorage) -> {screensaverMin, photoMin, nightStart, nightEnd}` (falls back per field to DEFAULTS on missing/invalid); `saveSettings(s, storage)`; `onSettingsChange(fn)`. Storage key `kitchen.settings.v1`.
- Produces: `time.js`: `isClockValid(date) -> boolean` (year ≥ 2024); `isNight(date, start 'HH:MM', end 'HH:MM') -> boolean`; `formatClock(date) -> 'HH:MM'` (24 h); `formatHebrewDate(date) -> string` (e.g. `יום רביעי, 2 בדצמבר`, via `Intl.DateTimeFormat('he-IL', {weekday:'long', day:'numeric', month:'long'})`); `serviceDay(date, nightEnd) -> 'YYYY-MM-DD'` (the date whose morning reset most recently happened: before `nightEnd` it is the previous calendar day).
- Produces: `main.js` mounts layout B regions with ids `#clock`, `#weather`, `#photo`, `#recipe`, `#sticky`, `#gear`, `#overlay`.

- [ ] **Step 1: Write failing tests:** `settings: defaults when empty`; `settings: invalid fields fall back` (`screensaverMin: -1`, `nightStart: '25:00'` → defaults for those, others kept); `settings: round trip`; `isClockValid: 1970 false, 2026 true`; `isNight` cases → 18:29 false, 18:30 true, 23:59 true, 00:00 true, 06:29 true, 06:30 false, 12:00 false; start == end → always false; start > end handled as wrap (covered above), start < end (`'01:00','05:00'`) → 03:00 true, 06:00 false; `serviceDay: 06:29 on Dec 2 → '2026-12-01', 06:30 → '2026-12-02'`; `formatClock(new Date(2026,11,2,7,5))` → `'07:05'`.
- [ ] **Step 2:** `cd kitchen && npm install && npx vitest run` → FAIL.
- [ ] **Step 3:** Scaffold: `npm install -D vite vitest`, `npm install @fontsource/fredoka @fontsource/playpen-sans-hebrew` (import only hebrew + latin subsets, weights 400/600/700 Fredoka, 400/600 Playpen). `vite.config.js` copies `dashboard/vite.config.js` targets, sets `base: './'`, adds the fake-api plugin for `serve` only. `index.html` `<html lang="he" dir="rtl">`, viewport 1280×800. Implement modules; fridge background and tokens from the approved mockup (`visual-style-v3.html` option 1).
- [ ] **Step 4:** `npx vitest run` → PASS; `npx vite build` → `dist/index.html` exists and `grep -rE "https?://" dist --include=*.html --include=*.css --include=*.js` finds no external URL (license comments excepted).
- [ ] **Step 5: Commit** `Kitchen: scaffold, settings and time logic`.

### Task 6: Weather magnets and rain sticky note

**Files:**
- Create: `kitchen/src/weather.js`, `kitchen/src/icons.js`, `kitchen/src/ui/weather-view.js`
- Test: `kitchen/test/weather.test.js`

**Interfaces:**
- Consumes: `LOCATION` (Task 5).
- Produces: `fetchWeather({fetch, lat, lon}) -> Promise<{forecast, fetchedAt, stale} | null>` (null on non-200/network error); `hoursFrom(forecast, now, count = 8) -> [{time: Date, label: 'עכשיו'|'HH', temp: number, code: number, isDay: boolean, pop: number}]` (first item is the current hour labelled `עכשיו`, then the following hours, crossing midnight into day 2); `rainAlert(forecast, now) -> Date|null` (first hour from now until 23:00 today with `precipitation_probability >= 50` or `weather_code` in drizzle/rain/showers/thunder codes 51–67, 80–82, 95–99); `iconFor(code, isDay) -> svgString` (covers every WMO code group: clear, partly cloudy, cloudy, fog, drizzle, rain, snow, showers, thunder; night variants for clear/partly cloudy).
- Produces: `startWeather(el, stickyEl, {fetch, now})` renders magnets and the sticky note (`☂` drawn as an SVG umbrella, text `גשם מ־HH:00`) and refreshes every 10 min; on failure retries with backoff 15 s → 30 s → 60 s → … capped at 10 min.

- [ ] **Step 1: Write failing tests** against the fixture: `hoursFrom: 8 hours starting at now`, `hoursFrom: crosses midnight` (now 22:10 → labels `עכשיו`,`23`,`00`,…), `rainAlert: none when all pop < 50 and no rain codes`, `rainAlert: first rainy hour today`, `rainAlert: ignores rain after 23:00`, `iconFor: every code 0–99 used by WMO returns an svg`, `weather: 503 shows placeholders and schedules a retry` (fake fetch returns 503 → magnets show `—`, a retry timer is set at 15 s), `weather: stale data shows updated-ago` (stale:true and fetchedAt 40 min ago → element text contains `עודכן לפני 40 דק׳`).
- [ ] **Step 2:** `npx vitest run test/weather.test.js` → FAIL.
- [ ] **Step 3:** Implement; magnets styled as round fridge magnets, current hour yellow, as in the mockup.
- [ ] **Step 4:** PASS; `npx vite` and check in a 1280×800 browser window that magnets and the sticky note match layout B.
- [ ] **Step 5: Commit** `Kitchen: hourly weather magnets and rain note`.

### Task 7: Photo polaroid and rotation

**Files:**
- Create: `kitchen/src/photos.js`, `kitchen/src/swipe.js`, `kitchen/src/ui/photo-view.js`
- Test: `kitchen/test/photos.test.js`, `kitchen/test/swipe.test.js`

**Interfaces:**
- Consumes: `loadSettings().photoMin` (Task 5).
- Produces: `createPhotoDeck({fetch, random}) -> { refresh(): Promise<void>, current(): {id,mtime}|null, next(), prev(), reason(): string|null }` (shuffled; `refresh` keeps the current photo if it is still listed); `photoUrl(id) -> '/api/photo/' + id`.
- Produces: `attachSwipe(el, {onLeft, onRight}, {minDx = 60, maxDy = 50})` — one-finger horizontal swipe; in RTL, swipe left = next. Returns detach fn.
- Produces: `startPhotos(el, {deck, settings})` advances every `photoMin` minutes, rescans before each advance, swipe flips immediately and restarts the timer. Caption = photo date in Hebrew (`d בMMMM yyyy`).

- [ ] **Step 1: Write failing tests:** `deck: shuffles all ids`, `deck: next/prev wrap`, `deck: refresh keeps current`, `deck: empty with reason no-permission`, `photos: 404 on a photo skips to the next` (img error → `next()` called once; all photos erroring stops after one full cycle and shows the empty state), `swipe: short or vertical moves ignored`, `swipe: left calls onLeft`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement. Polaroid shows the photo with `object-fit: cover` inside the frame (portrait and landscape fixtures both fill it); empty state is an empty polaroid with the hint `אין עדיין תמונות` and a smaller line `מוסיפים מהמחשב לתיקייה Pictures/HomeHQ`.
- [ ] **Step 4:** PASS; visual check with the 3 fixtures and with an empty fixture folder.
- [ ] **Step 5: Commit** `Kitchen: photo polaroid with rotation and swipe`.

### Task 8: Recipes, ticks and step view

**Files:**
- Create: `kitchen/src/recipes.json`, `kitchen/src/recipes.js`, `kitchen/src/ticks.js`, `kitchen/src/ui/recipe-view.js`, `kitchen/src/ui/steps-view.js`
- Test: `kitchen/test/recipes.test.js`, `kitchen/test/ticks.test.js`

**Interfaces:**
- Consumes: `serviceDay`, `loadSettings().nightEnd` (Task 5); `attachSwipe` (Task 7).
- Produces: `recipes.json` = array of `{ id: string, title: string, ingredients: [{ name, amount }], steps: [string] }`, 6 entries, Hebrew. Rules: built around banana, dates, apple, almond butter, water, chia (ground or soaked); no honey, no added sugar, no whole nuts/seeds; 3–6 short steps each; amounts for one toddler serving.
- Produces: `validateRecipes(list) -> string[]` (problems; empty = OK); `createTicks({storage, now, nightEnd}) -> { isTicked(recipeId, index), toggle(recipeId, index), resetIfNewDay() }`, storage key `kitchen.ticks.v1` holding `{ day: serviceDay, ticked: { [recipeId]: number[] } }`; `resetIfNewDay` only clears when the clock is valid and `serviceDay(now)` > stored day.
- Produces: `startRecipes(el, overlayEl, {recipes, ticks})` — card shows title, ingredient list (tap toggles), `בואו נכין` button, page dots; swipe changes recipe; button opens `steps-view` in `#overlay`: one step at a time, `הבא` / `הקודם` / `סגירה`, step counter `שלב 2 מתוך 4`.

- [ ] **Step 1: Write failing tests:** `recipes: 6 valid recipes` (`validateRecipes(json)` is `[]`, ids unique); `recipes: no forbidden words` (no recipe text contains `דבש`, `סוכר`); `ticks: toggle and persist`; `ticks: reset at 06:30 next morning`; `ticks: no reset at 06:29`; `ticks: clock jump from 1970 does not clear today's ticks` (stored day = today; `resetIfNewDay` with a 1970 date → unchanged; then with the real time → unchanged); `ticks: change of nightEnd setting respected`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Write the recipes and implement. Card styled as the taped lined index card in Playpen Sans Hebrew; ticked items get a handwritten ✓ (SVG) and strike-through.
- [ ] **Step 4:** PASS; visual check: long ingredient names wrap inside the card; 6 ingredients fit without scrolling at 1280×800.
- [ ] **Step 5: Commit** `Kitchen: swipeable smoothie recipes, ticks and step view`.

### Task 9: Settings card

**Files:**
- Create: `kitchen/src/ui/settings-view.js`
- Test: `kitchen/test/settings-view.test.js`

**Interfaces:**
- Consumes: `loadSettings`, `saveSettings`, `onSettingsChange` (Task 5).
- Produces: `startSettings(gearEl, overlayEl)` — gear magnet opens a fridge-style card with: screensaver delay (choices 5, 10, 15, 30, 60 min), photo interval (1, 2, 5, 10, 30 min), night start and end (steppers in 15-minute steps). Big `+`/`−` buttons (no typing). `שמירה` saves and fires `onSettingsChange`; `ביטול` closes without saving.

- [ ] **Step 1: Write failing tests:** `settings view: shows current values`, `settings view: stepper wraps 23:45 → 00:00`, `settings view: save persists and notifies`, `settings view: cancel leaves storage unchanged`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement; photo timer and screensaver pick up changes without reload.
- [ ] **Step 4:** PASS; visual check of the card at 1280×800.
- [ ] **Step 5: Commit** `Kitchen: settings card`.

### Task 10: Clock, screensaver, night mode, daily reload

**Files:**
- Create: `kitchen/src/idle.js`, `kitchen/src/ui/clock-view.js`, `kitchen/src/ui/screensaver-view.js`
- Modify: `kitchen/src/main.js`
- Test: `kitchen/test/idle.test.js`, `kitchen/test/clock.test.js`

**Interfaces:**
- Consumes: Tasks 5–9.
- Produces: `createIdle({delayMs, onSleep, onWake, now})` with `touch(event) -> boolean` (returns `true` when the touch only woke the saver; caller then calls `preventDefault` + `stopPropagation` in the capture phase), `setDelay(ms)`, `tick()`.
- Clock view: `HH:MM` + Hebrew date, `—` while `!isClockValid`, re-render every 10 s. Night: `document.body.classList.toggle('night', isNight(...))`, dark palette and larger clock. Screensaver: by day photos full-screen (same deck, same interval) with a small clock; at night only the big clock on dark. Daily `location.reload()` at 03:00 (only when the clock is valid). `ticks.resetIfNewDay()` runs on every clock tick.

- [ ] **Step 1: Write failing tests:** `idle: sleeps after delay`; `idle: touch resets timer`; `idle: waking touch is swallowed` (asleep → `touch()` returns true and `onWake` fires; next touch returns false); `idle: setDelay applies immediately`; `clock: dash while 1970`; `clock: night class between 18:30 and 06:30`; `clock: screensaver at night shows clock only`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement and wire everything in `main.js` (capture-phase `touchstart`/`pointerdown` listener on `document` feeds `idle.touch`).
- [ ] **Step 4:** `npx vitest run` → all PASS; `npx vite build` → OK; visual check with shortened timers via `?debugTimers=1` (screensaver after 10 s, night forced with `?night=1`).
- [ ] **Step 5: Commit** `Kitchen: clock, screensaver, night mode, daily reload`.

### Task 11: Bundle, install and verify on the frame

**Files:**
- Create: `kitchen/README.md` (owner commands: build, install, push photos)

**Interfaces:**
- Consumes: everything above.
- Owner commands documented in `kitchen/README.md`:
  - Build: `cd kitchen && npm ci && npx vite build`, then `$env:KIOSK_SITE="<repo>\kitchen\dist"` and `dashboard\kiosk\build.ps1` (with JDK bin on PATH).
  - Push photos: `adb shell mkdir -p /sdcard/Pictures/HomeHQ` and `adb push <folder>\. /sdcard/Pictures/HomeHQ/` (Windows path).

- [ ] **Step 1:** Build page and APK as documented; `apksigner verify` shows cert `3f2202cb…` (same key as installed); `aapt2 dump badging` lists `READ_EXTERNAL_STORAGE`; record APK SHA-256.
- [ ] **Step 2 (owner OK required):** `adb install -r` the APK; `adb shell pm grant com.wesbos.homehq android.permission.READ_EXTERNAL_STORAGE`; `adb shell am start -n com.wesbos.homehq/.MainActivity --es url http://127.0.0.1:8765/`; `mkdir -p` and push 3 sample photos.
- [ ] **Step 3:** Verify by `adb exec-out screencap -p` and logcat: dashboard renders RTL, weather magnets show real data (log shows a successful HTTPS fetch, no certificate errors), photos rotate, Home still `always="true"`, navigation service bound.
- [ ] **Step 4 (owner on the panel):** touch ticks, swipe photo and recipe, step view, settings save, screensaver after a short setting then wake without side effect, night look (temporarily set night start to now).
- [ ] **Step 5 (owner OK required):** reboot; after boot: page loads, clock shows `—` then the time, weather and photos return, buttons nudge works, Wi-Fi still connected with Frameo disabled. Restore settings to 15 min / 2 min / 18:30–06:30.
- [ ] **Step 6:** Update `frames/classic10-charm/SETUP.md` (installed APK hash, permission grant, URL, photo folder, undo: reinstall previous APK, `pm revoke … READ_EXTERNAL_STORAGE`). Commit `Kitchen: README and install notes`.
