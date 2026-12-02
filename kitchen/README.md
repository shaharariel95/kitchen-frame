# Kitchen dashboard (Classic10 Charm)

Hebrew fridge-door dashboard: hourly weather for Jerusalem, smoothie recipes for a
1-year-old (swipe, tick, step-by-step), photos from the frame, screensaver, night mode, settings.
It is bundled inside the Home HQ kiosk and served at `http://127.0.0.1:8765/`; the kiosk provides
`/api/photos`, `/api/photo/<id>` and `/api/weather`. Design: `docs/superpowers/specs/2026-12-02-kitchen-dashboard-design.md`.

## Develop

```sh
cd kitchen
npm ci
npx vite            # http://localhost:5173 with a fake API (real weather sample + 3 sample photos)
npx vitest run
```

Dev-only URL switches: `?fake=down` (weather offline), `?fake=nophotos`, `?debugTimers=1`
(screensaver after 10 s), `?night=1` (force night mode).

## Build and install (Windows, PowerShell, from the repo root)

```powershell
cd kitchen; npm ci; npx vite build; cd ..
$env:JAVA_HOME = "C:\Program Files\Java\jdk-18.0.2.1"; $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$env:KIOSK_SITE = "$PWD\kitchen\dist"
powershell -ExecutionPolicy Bypass -File dashboard\kiosk\build.ps1
adb install -r dashboard\kiosk\build\homehq.apk
adb shell pm grant com.wesbos.homehq android.permission.READ_EXTERNAL_STORAGE
adb shell am start -n com.wesbos.homehq/.MainActivity --es url http://127.0.0.1:8765/
```

## Add photos from the PC

```powershell
adb shell mkdir -p /sdcard/Pictures/HomeHQ
adb push C:\path\to\photos\. /sdcard/Pictures/HomeHQ/
```

New photos appear within one photo interval (default 2 minutes). JPG, PNG and WebP are shown.

## Using it

- Weather: swipe the magnets sideways for the next 24 hours; tap them for the next 7 days.
- Recipes: swipe the card for another smoothie, tap an ingredient to tick it, `בואו נכין` for steps.
  Each morning (end of night mode) the ticks clear and the next smoothie comes up.
- Moon magnet: turns the screen fully off (black + backlight off); any touch turns it on. It also
  comes back on when night mode ends and when a timer finishes.
- Photo: swipe to flip, tap for full-screen photos.
- Timer magnet (above the gear): pick minutes; when time is up the screen wakes and beeps until `עצרו`.
  Recipe steps that mention minutes have a timer button.
- Baby magnet: time since the last meal; tap to stamp a meal or a diaper change.
- Cart magnet: tap items to put them on the shopping list (red); the badge shows how many.
- Under the magnets: today's low–high and the Hebrew date. The sticky note shows rain, or a
  dressing hint (cold, hot, strong sun). The days card also shows sunrise, sunset and high UV.
- Any card left open closes itself after 2 quiet minutes (not the timer alarm).

## Settings

Tap the gear magnet (bottom left): screensaver delay, photo interval, night-mode start and end.
Defaults: 15 min, 2 min, 18:30–06:30. Recipes are in `src/recipes.json`; change them and rebuild.
