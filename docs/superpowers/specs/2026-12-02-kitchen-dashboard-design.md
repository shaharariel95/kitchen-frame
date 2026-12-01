# Kitchen dashboard for the Classic10 Charm — design

Date: 2026-12-02. Status: draft for owner review.
Device: Dragon Touch Classic10 Charm (Frameo), see `docs/dragontouch-classic10-charm.md` and the
owner's private record `frames/classic10-charm/SETUP.md`.

## Intent

The owner wants the frame on the kitchen wall to be a small, friendly, touchable screen for their
own day, not a family planner. Three things matter, in this order of daily use:

1. **Today's weather, hour by hour**, like Google's hourly weather, for Jerusalem
   (ירושלים, 31.778 N, 35.234 E, `Asia/Jerusalem`).
2. **Smoothie recipes for their 1-year-old** (banana, dates, apple, almond butter, water, a little
   chia), to follow while making one: tick ingredients, step through the method.
3. **Their photos**, from the frame itself, shown large on the dashboard and as a screensaver.

It must look like it belongs in a home kitchen: warm, a little cartoonish, playful, readable from
across the room, and easy to tap with busy hands. All text is **Hebrew, right-to-left**.

## Goals

- A main screen in the chosen **"fridge door"** style and **layout B (side by side)**:
  - Top: clock and date (right), today's hourly weather as a row of round fridge magnets with the
    current hour highlighted.
  - Below: a large pinned polaroid photo (left) and the full recipe card (right), side by side.
  - A yellow sticky note with a rain alert ("☂️ גשם מ־16:00") only when rain is expected today.
  - Reference mockup: `.superpowers/brainstorm/390-1796163246/content/layout.html`, option B
    (local only, not committed); style reference in `visual-style-v3.html`, option 1.
- **Interaction**
  - Swipe the photo left/right to change it; it also advances by itself.
  - Swipe the recipe card left/right to move between recipes.
  - Tap an ingredient to tick it (handwritten ✓ and strike-through). Ticks reset by themselves
    each morning at the end of night mode.
  - **"בואו נכין"** opens a step-by-step view of the current recipe: one step at a time, large
    text, next/back, close.
  - A small gear magnet opens a **settings** card (fridge style) with:
    screensaver delay, photo interval, night-mode start, night-mode end.
- **Screensaver**: after a period with no touch, photos full-screen with only a small clock.
  Any touch returns to the main screen (that touch must not also act on the main screen).
- **Night mode**: between the configured times the page dims (dark palette) and the clock gets
  bigger. *Designer's call:* the screensaver during night mode shows only a big clock on a dark
  background, not photos, so no bright slideshow runs all night in a dark kitchen.
- **Defaults (owner's choices)**: screensaver after **15 min**; new photo every **2 min**;
  night mode **18:30–06:30**. All four editable in settings; values persist across reboots.
- **Recipes**: a starter set of about **6** smoothies suitable for a 1-year-old, written in
  Hebrew, each with ingredients (with amounts) and short steps. Based on banana, dates, apple,
  almond butter, water, chia. The owner confirmed chia is prepared (ground or soaked) and nuts are
  already introduced, so no warnings are needed on the cards. No honey, no added sugar, no whole
  nuts or seeds in any recipe.
- **Photos** come from one folder on the frame, `/sdcard/Pictures/HomeHQ/`, which the owner fills
  from the PC with `adb push`. Shown in shuffled order. New photos are picked up without a reboot
  (rescan at least every photo interval). The design doc's deliverables include the one-line
  `adb push` command for the owner.
- **Frameo is not used.** The owner chose ADB only and had Frameo disabled
  (`pm disable net.frameo.frame`, 2026-12-02, data not cleared), so nothing competes with the
  kiosk for the screen. Adding Frameo photos later would be a separate change.
- **Extras the owner accepted**: big clock, night mode, rain alert.

## Non-goals

- Editing or adding recipes on the frame. Recipes will be edited **from the PC later**; that
  workflow (a recipes file plus one push command) is a **separate later project**. This build only
  keeps the recipe data in one JSON file so that project is easy.
- Choosing the city on the frame. The location is a constant in the page's config for now.
- Calendar, chores, shopping, family members, smart-home, agents — everything else in the repo's
  demo dashboard.
- Uploading photos from the frame anywhere, or fetching photos from cloud services.
- Changing the screen's backlight. Night mode is visual only (the frame stays on while plugged in
  by design: `stay_on_while_plugged_in 7`).
- Pushing anything upstream. All work stays on local branches.

## Anti-goals (would make it a failure even if it works)

- Generic "AI app" look: identical rounded SaaS cards, cream + terracotta, middle-dot meta strings,
  arrows on buttons, ALL-CAPS labels. It must read as a fridge door (magnets, taped index card,
  sticky note, pinned polaroid).
- Text too small or low-contrast to read from about 2–3 m.
- Any dependency on the PC or an outside service being up, except the weather source. No CDN
  fonts, scripts or images.
- API keys or secrets in the page.
- Weakening certificate checks anywhere.
- Breaking the existing kiosk features (two-finger menu, floating Back/Dashboard buttons, the
  boot nudge in commit 54e6b7c, offline screen, captive-portal handling).

## Constraints (verified on this unit)

- Android 6.0.1, WebView 106.0.5249.126, 1280×800 at density 160, landscape. Touch screen.
- Vite builds must keep `target: 'chrome106'` and `cssTarget: 'chrome61'` (this WebView rejects
  4/8-digit hex colours; see `dashboard/vite.config.js`). Follow
  `docs/building-for-the-frame.md` (safe/avoid lists, survival rules: retry with backoff, show last
  good data marked stale, daily reload ~03:00, hashed asset names, `index.html` no-cache).
- The clock is wrong (1970) for ~20 s after every boot until network time arrives; the kiosk
  already nudges network time. The page must not show nonsense (e.g. hide the clock or show "—"
  while the year is < 2024) and must re-evaluate night mode and the morning tick reset when the
  clock jumps.
- **Trust store**: no ISRG Root X1 on the frame. `api.open-meteo.com` uses Let's Encrypt
  (chain: YE2 → Root YE → ISRG Root X2 → ISRG Root X1) and **fails** on this WebView. Google Trust
  Services / GlobalSign chains work.
- Root is available, but the design must not write to `/system`.
- The kiosk owns two-finger 1.5 s hold (its native menu). Page gestures must be one-finger.
- The frame's on-screen keyboard is unsuitable for Hebrew typing; nothing in this design needs
  typing.
- Treat any `.jpg/.jpeg/.png/.webp` (case-insensitive) in the photo folder as a photo and ignore
  everything else. The kiosk creates the folder if it is missing (or the push command does).
- Frameo is disabled on this unit; the kiosk is the only HOME app (`always="true"`). Disabling it
  left Wi-Fi intact (checksum of `wpa_supplicant.conf` unchanged); a reboot with Frameo disabled
  is part of the on-frame tests.

## Approaches

### Where the page lives

Decided: **bundled inside the kiosk APK** (`KIOSK_SITE`), served by the kiosk at
`http://127.0.0.1:8765/`. A page loaded from a website could not read the frame's local photos
(an HTTPS page can't call the kiosk's local `http://` address), and bundling makes it work with no
internet except the weather. Hosting on Cloudflare like the demo was rejected for that reason.

### Weather source (the owner picked 2)

1. Page fetches `http://api.open-meteo.com` over plain HTTP (works today). Rejected: unencrypted
   and stops working if Open-Meteo drops HTTP.
2. **Chosen: the kiosk fetches Open-Meteo over HTTPS** with a trust store of the system CAs **plus
   ISRG Root X1 bundled in the APK**, full certificate and hostname verification, and serves the
   result to the page from a local endpoint. Encrypted, no outside dependency besides Open-Meteo,
   and the kiosk is being extended for photos anyway.
3. A Cloudflare Worker relay (`workers.dev` works on the frame). Rejected: needs an account and an
   extra service that can break.
4. Adding ISRG Root X1 to `/system/etc/security/cacerts`. Rejected: writes to `/system`.

### Photos

Decided: the kiosk (a real app on the frame) reads the photo folder and serves files to the page
from local endpoints. Needs `READ_EXTERNAL_STORAGE`, granted once with
`adb shell pm grant com.wesbos.homehq android.permission.READ_EXTERNAL_STORAGE` (Android 6 runtime
permission; target SDK 28).

## How it fits together

```
Frame
├── Home HQ kiosk (com.wesbos.homehq, branch kitchen-dashboard, based on 54e6b7c)
│   ├── WebView → http://127.0.0.1:8765/  (bundled page, assets/site/)
│   ├── /api/photos        → JSON list of photos in the folder
│   ├── /api/photo/<id>    → the image bytes
│   └── /api/weather       → cached Open-Meteo forecast (HTTPS + bundled ISRG Root X1)
└── Photos: /sdcard/Pictures/HomeHQ/ (adb push from the PC)
```

All three endpoints are answered inside the existing `shouldInterceptRequest` → `localAsset`
path; nothing listens on a real port.

### Kiosk endpoints (decided shape; details to the builder)

- `GET /api/photos` → `{"photos":[{"id":"…","mtime":…}], "scanned": <epoch ms>}`. `id` is opaque
  and must not allow path traversal (e.g. an index into the current scan or a hash, mapped back
  server-side). Empty list when the permission is missing or folders are empty, plus a field the
  page can use to say why (e.g. `"reason":"no-permission"`).
- `GET /api/photo/<id>` → image bytes with the right MIME type; 404 for unknown ids.
  Large photos: the WebView decodes full-size JPEGs; if memory proves a problem on the device,
  downscaling on the kiosk side is the builder's call.
- `GET /api/weather` → Open-Meteo JSON for the configured location with at least hourly
  `temperature_2m`, `precipitation_probability`, `weather_code`, `is_day`, plus `current` and
  `daily` max/min, `timezone=Asia/Jerusalem`, `forecast_days=2` (so the evening still has the next
  hours). The kiosk caches the last good response (memory + a file in app storage), refreshes at
  most every 30 min, and on failure serves the cache with its fetch time so the page can show
  "updated N minutes ago". Location comes from query parameters sent by the page (`lat`, `lon`),
  validated as numbers.
- The bundled root certificate: ISRG Root X1 PEM in the APK, with its SHA-256 fingerprint checked
  in a host test so a wrong file can't slip in. Trust = system CAs + this one root; standard
  hostname verification; no custom "trust all".

### Page (new app)

- New Vite app in `kitchen/` at the repo root (separate from Wes's `dashboard/`), built with
  `KIOSK_SITE=kitchen/dist` into the kiosk. Same Vite targets as `dashboard/`.
- Plain JS/CSS like the existing dashboard (no framework required); builder may choose otherwise
  if it stays within WebView 106 and the bundle stays small.
- Fonts bundled (both SIL OFL, Hebrew support): **Fredoka** (numbers, headings, buttons) and
  **Playpen Sans Hebrew** (handwritten recipe card, sticky notes, captions).
- Icons: own SVG drawings in the fridge style (weather set mapped from Open-Meteo `weather_code`
  day/night, gear, tick). No emoji in the final build (emoji rendering on Android 6 is old/uneven).
- Settings stored in `localStorage` (persists in this WebView; verified kiosk enables DOM storage).
- Recipes in `kitchen/src/recipes.json` (array of `{id, title, ingredients:[{name, amount}],
  steps:[…]}`), loaded at start. Tick state per recipe in `localStorage`, cleared at the morning
  reset.
- Location constant: Jerusalem, 31.778, 35.234.

### Kiosk launch

After install: `am start -n com.wesbos.homehq/.MainActivity --es url http://127.0.0.1:8765/`
(Home stays as set). Changing `DEFAULT_URL` in this branch to the local URL is the builder's call.

## Testing

- Kiosk: host tests in the style of `test-navigation.py` (compile real methods against fakes) for
  photo listing/ids/path safety, the endpoint routing, and the weather cache/fallback logic; a
  host test that the bundled root's fingerprint is ISRG Root X1; existing navigation and lifecycle
  tests still pass.
- Page: runs in desktop Chromium against a small fake of the three endpoints, at 1280×800, RTL.
  Checks: layout, swipe, ticks and morning reset, step view, settings persistence, screensaver
  timing (with shortened timers), night mode, rain sticky on/off, clock hidden while year < 2024.
- On the frame (each install needs the owner's OK): screenshot via `screencap`; owner confirms on
  the panel that touch, swipes, step view, settings and screensaver feel right; reboot test that
  the page, photos, weather and the navigation nudge all come back.

## Left to the builder

- Exact visual details within the fridge style (sizes, rotations, colours), as long as text is
  readable from 2–3 m and the anti-goals are avoided.
- Swipe thresholds, animation (sparingly), how the step view looks.
- Photo order/shuffle details, caption text (file date is fine), downscaling.
- How the page shows "no photos yet" (a friendly empty polaroid with a hint).
- The 6 recipes' exact content within the rules above.
- Code structure in both kiosk and page.
