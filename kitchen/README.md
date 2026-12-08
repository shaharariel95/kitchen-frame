# Kitchen dashboard (Classic10 Charm)

Hebrew fridge-door dashboard: hourly weather for your location, smoothie recipes for a
1-year-old (swipe, tick, step-by-step), photos from the frame, screensaver, night mode, settings.
It is bundled inside the Home HQ kiosk and served at `http://127.0.0.1:8765/`; the kiosk provides
`/api/photos`, `/api/photo/<id>` and `/api/weather`. Design: `docs/superpowers/specs/2026-12-02-kitchen-dashboard-design.md`.

## Develop

Your location and the child's birthday go in `src/personal.js` (git-ignored): copy
`src/personal.example.js` and fill it in. Without it the build uses the example values; tests
always do.

```sh
cd kitchen
npm ci
npx vite            # http://localhost:5173 with a fake API (real weather sample + 3 sample photos)
npx vitest run
```

Dev-only URL switches: `?fake=down` (weather offline), `?fake=norain` (only the rain amounts
offline: looks as before them), `?fake=storm` (thunder now), `?fake=maybe` (only 1 of 5 forecasts
wet around noon), `?fake=calm` (dry today and tomorrow), `?fake=nophotos`, `?fake=nowifi` (Wi-Fi
on but not connected, no forecast at all), `?fake=wifioff` (Wi-Fi switched off), `?fake=nointernet`
(Wi-Fi up, no internet), `?fake=noweather` (internet fine, the weather service failing); the last
three serve a forecast from 3 hours ago, and their note shows after 2 minutes. `?clock=1970` (the
clock before network time), `?debugTimers=1` (screensaver after 10 s), `?night=1` (force night mode).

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

- Weather: the big yellow magnet beside the clock is now; swipe the hour magnets sideways for the
  next 24 hours. Tap now, the hours or the מחר magnet for the next 7 days, then tap a day there to
  see it hour by hour (the buttons along the bottom switch days; כל השבוע goes back).
- Recipes: the red שייק magnet opens the recipe card. Swipe it for another smoothie, tap an
  ingredient to tick it (the magnet shows "2/5"), `בואו נכין` for steps (סגירה there goes back to
  the card). Each morning (end of night mode) the ticks clear and the next smoothie comes up.
- Moon magnet: turns the screen fully off (black + backlight off); any touch turns it on. It also
  comes back on when night mode ends and when a timer finishes.
- Photo: swipe to flip, tap for full-screen photos, long-press to keep one, heart for a favourite.
- Timer magnet: pick a name and minutes; two can run. When time is up the screen wakes and beeps
  until `עצרו`. Recipe steps that mention minutes have a timer button.
- Cart magnet: tap items to put them on the shopping list (red); the badge shows how many.
- Under the hours: today's low–high (in the evening, tonight's low) and the Hebrew date.
- Notes beside מחר: the top one warns of a storm or rain; the one under it shows a holiday or
  Hanukkah candle, the best time to go out, a dressing hint or the birthday.
- A blue-grey note in the weather note's place (and on the screensaver) says why the forecast is
  old or missing: אין Wi-Fi, אין אינטרנט or אין חיבור לשירות מזג האוויר. The frame rejoins Wi-Fi by
  itself; the note goes once a fresh forecast arrives.
- Any card left open closes itself after 2 quiet minutes (the recipe after 10; never the timer alarm).

## What the colours mean

| Colour | Meaning | At night |
|---|---|---|
| Yellow magnet | Now (beside the clock) | Dark magnet with a yellow ring and a yellow temperature |
| Blue fill in a magnet | Rain chance: it fills up to the chance | Deep blue fill |
| Orange ring around a magnet | A storm hour (thunder, or gusts of 50 km/h or more) | Darker orange ring |
| Orange note | Storm warning, with the strongest gusts | Dark note with an orange band and orange writing |
| Yellow note (blue or red magnet) | Rain, a holiday, the best time out, a hint | Dark note with a yellow band and yellow writing |
| Peach magnet in the hours | Sunrise or sunset | Plum magnet with peach writing |

Rain amounts (from five forecasts; nothing shows if they can't be fetched):

| Mark | Meaning |
|---|---|
| 1 / 2 / 3 solid drops | Drizzle (from 0.2 mm) / rain (from 1 mm) / heavy rain (from 4 mm) in that hour; most forecasts agree |
| Hollow drops | Only some forecasts expect rain: maybe |
| `כ־N מ״מ` | The likely total for the day (the middle forecast) |
| Glass in the 7-day card | Water = the likely total, pale band = how high it might go; ticks at 5, 10 and 20 mm |

## Settings

Tap the gear magnet (bottom left): screensaver delay, photo interval, night-mode start and end.
Defaults: 15 min, 2 min, 18:30–06:30. Recipes are in `src/recipes.json`; change them and rebuild.
