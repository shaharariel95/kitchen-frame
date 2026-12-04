# Kitchen frame

A cheap Android photo frame turned into a Hebrew fridge-door dashboard for a family kitchen:
the clock, the hourly weather and how much rain is really coming, family photos, smoothie
recipes for a toddler, timers and a shopping list. It is readable from across the room and
dims itself at night.

![The main screen on a stormy day](docs/images/kitchen/main.png)

The photos in these screenshots are drawn placeholders; the real frame shows the family's own.

## What's on it

**The main screen.** The clock and the "now" magnet, the next 24 hours as magnets you can swipe,
tomorrow, notes for storms, rain, holidays and the best time to go out, and a photo in a
polaroid. Drops under each hour show how much rain is expected: solid when most forecasts
agree, hollow when only some do.

**The week and the day.** Tap "now" for the next 7 days, with a rain gauge per day (the likely
total and how high it might go), then tap a day to see it hour by hour.

| The next 7 days | One day, hour by hour |
|---|---|
| ![The 7-day card](docs/images/kitchen/week.png) | ![The day card](docs/images/kitchen/day.png) |

**The screensaver.** After 15 quiet minutes (a setting) the photo takes over, with the time, the weather
and the child's age at the time of the photo large enough to read from the other side of the
kitchen. Portrait and landscape photos get their own layouts. Once a day it opens with "then and
now": a photo from today beside one from a year ago.

| Portrait photo | Landscape photo |
|---|---|
| ![The screensaver with a portrait photo](docs/images/kitchen/saver-portrait.png) | ![The screensaver with a landscape photo](docs/images/kitchen/saver-landscape.png) |

![Then and now](docs/images/kitchen/then-and-now.png)

**Night.** In the evening (18:30 to 06:30 by default) the dashboard switches to dark colours, and the night screensaver is a big,
dim clock with the weather under it.

| Night mode | Night screensaver |
|---|---|
| ![The main screen at night](docs/images/kitchen/night.png) | ![The night screensaver](docs/images/kitchen/saver-night.png) |

**Recipes, timers and shopping.** Swipe through smoothie recipes, tick off ingredients, scale
them and follow the steps; steps that mention minutes start a timer. Missing items go on the
shopping list.

![The recipe card](docs/images/kitchen/recipe.png)

## How it works

- **The frame:** a Dragon Touch Classic10 Charm (Android 6, 1280×800), rooted and reached with
  `adb` over Wi-Fi. See [the device notes](docs/dragontouch-classic10-charm.md).
- **[`kitchen/`](kitchen):** the dashboard itself, a Vite web app in Hebrew (RTL), written for the
  frame's WebView 106.
- **[`dashboard/kiosk/`](dashboard/kiosk):** a small full-screen WebView app that serves the
  dashboard from the frame at `http://127.0.0.1:8765/`, reads photos from the frame's storage and
  fetches the weather from [Open-Meteo](https://open-meteo.com/) (one forecast for temperatures
  and rain chances, five forecasts for rain amounts).

To develop, build, install and add photos, see **[kitchen/README.md](kitchen/README.md)**. It also
has the full legend of colours and marks.

## Your own details stay local

The home location and the child's birthday live in `kitchen/src/personal.js`, which git ignores.
Copy `kitchen/src/personal.example.js` to start. Photos stay on the frame and are never part of
the repo.

## Credits

Forked from Wes Bos's [photo-frame-dashboard](https://github.com/wesbos/photo-frame-dashboard),
which covers taking over Android photo frames in general: unlocking and rooting many models,
the kiosk app, and the rules for doing it safely. Its guides are in [`docs/`](docs); start with
the [device index](docs/devices.md) or the upstream README.

MIT licence, see [LICENSE](LICENSE).
