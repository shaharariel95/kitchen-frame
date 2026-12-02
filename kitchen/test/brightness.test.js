import { describe, it, expect, vi } from 'vitest';
import { brightnessFor, createBrightness, FULL } from '../src/brightness.js';

describe('brightness', () => {
  it('dims only at night, without the night light or a wake from the blackout', () => {
    expect(brightnessFor({ night: true, nightLight: false, woke: false, level: 30 })).toBe(30);
    expect(brightnessFor({ night: true, nightLight: true, woke: false, level: 30 })).toBe(FULL);
    expect(brightnessFor({ night: true, nightLight: false, woke: true, level: 30 })).toBe(FULL);
    expect(brightnessFor({ night: false, nightLight: false, woke: false, level: 30 })).toBe(FULL);
  });

  it('sends each change once and retries after a failure', async () => {
    let fail = true;
    const send = vi.fn(async () => { if (fail) throw new Error('kiosk busy'); });
    const b = createBrightness(send);
    b.update(30);
    await Promise.resolve(); await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    fail = false;
    b.update(30); // the failed one is sent again
    await Promise.resolve(); await Promise.resolve();
    b.update(30); // now it is known
    b.update(FULL);
    await Promise.resolve(); await Promise.resolve();
    expect(send.mock.calls.map((c) => c[0])).toEqual([30, 30, FULL]);
  });
});
