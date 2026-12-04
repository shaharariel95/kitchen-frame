// The home's location and the little one's birthday live in the git-ignored src/personal.js
// (copy src/personal.example.js); without it the build uses the example values.
export { LOCATION, BIRTHDAY } from '#personal';

export const DEFAULTS = {
  screensaverMin: 15,
  photoMin: 2,
  nightStart: '18:30',
  nightEnd: '06:30',
  nightBrightness: 30, // backlight at night, 10–100 on the kiosk's 0–255 scale
  photoOrder: 'shuffle',
  door: 'mint',
};
