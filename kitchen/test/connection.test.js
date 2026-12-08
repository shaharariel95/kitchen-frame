import { describe, it, expect } from 'vitest';
import { fetchStatus, brokenLink, problemNote, sinceText, PROBLEM_GRACE_MS } from '../src/connection.js';

const status = (wifi, internet = false) => ({ wifi, internet, weather: { okAt: null, error: null } });
const now = new Date(2026, 11, 8, 19, 58);
const threeHoursAgo = now.getTime() - 3 * 3600 * 1000;
const note = (over) => problemNote({ status: status('connected', true), fresh: false, lastedMs: PROBLEM_GRACE_MS, fetchedAt: threeHoursAgo, now, ...over });

describe('the first broken link', () => {
  it('Wi-Fi off or disconnected, then internet, then the weather service', () => {
    expect(brokenLink(status('off'), false)).toBe('wifi');
    expect(brokenLink(status('disconnected'), false)).toBe('wifi');
    expect(brokenLink(status('connected', false), false)).toBe('internet');
    expect(brokenLink(status('connected', true), false)).toBe('weather');
  });
  it('nothing while the forecast is fresh, or without a status', () => {
    expect(brokenLink(status('off'), true)).toBeNull();
    expect(brokenLink(status('connected', false), true)).toBeNull();
    expect(brokenLink(null, false)).toBeNull();
  });
});

describe('the problem note', () => {
  it('no Wi-Fi: trying again when disconnected, switched off when off', () => {
    expect(note({ status: status('disconnected') })).toEqual({ icon: 'wifi', big: 'אין Wi-Fi', small: 'מנסה להתחבר שוב' });
    expect(note({ status: status('off') })).toEqual({ icon: 'wifi', big: 'אין Wi-Fi', small: 'הוויי-פיי כבוי' });
  });
  it('no internet, with how old the forecast is', () => {
    expect(note({ status: status('connected', false) })).toEqual({ icon: 'net', big: 'אין אינטרנט', small: 'התחזית מלפני 3 שעות' });
  });
  it('internet fine, weather service failing', () => {
    expect(note({})).toEqual({ icon: 'cloud', big: 'אין חיבור לשירות מזג האוויר', small: 'התחזית מלפני 3 שעות' });
  });
  it('no small line without a forecast, or when the clock is not set yet', () => {
    expect(note({ fetchedAt: null }).small).toBe('');
    expect(note({ now: new Date(1970, 0, 1, 2, 0) }).small).toBe('');
    expect(note({ status: status('disconnected'), fetchedAt: null }).small).toBe('מנסה להתחבר שוב');
  });
  it('silent for the first 2 minutes of a problem', () => {
    expect(note({ lastedMs: PROBLEM_GRACE_MS - 1 })).toBeNull();
    expect(note({ lastedMs: 0, status: status('off') })).toBeNull();
    expect(note({ lastedMs: PROBLEM_GRACE_MS })).not.toBeNull();
  });
  it('gone once the forecast is fresh, and never without a status', () => {
    expect(note({ fresh: true, lastedMs: 60 * PROBLEM_GRACE_MS })).toBeNull();
    expect(note({ status: null, lastedMs: 60 * PROBLEM_GRACE_MS })).toBeNull();
  });
});

describe('how long ago', () => {
  it('minutes and hours in words', () => {
    expect(sinceText(20 * 1000)).toBe('דקה');
    expect(sinceText(60 * 1000)).toBe('דקה');
    expect(sinceText(20 * 60 * 1000)).toBe('20 דקות');
    expect(sinceText(60 * 60 * 1000)).toBe('שעה');
    expect(sinceText(2 * 3600 * 1000)).toBe('שעתיים');
    expect(sinceText(3 * 3600 * 1000 + 10 * 60 * 1000)).toBe('3 שעות');
    expect(sinceText(17 * 3600 * 1000)).toBe('17 שעות');
  });
});

describe('reading /api/status', () => {
  const answer = (code, body) => async () => ({ ok: code === 200, status: code, json: async () => body });
  it('passes a good answer through', async () => {
    const s = status('disconnected');
    expect(await fetchStatus({ fetch: answer(200, s) })).toEqual(s);
  });
  it('null for an older kiosk (404), a failed request or a strange answer', async () => {
    expect(await fetchStatus({ fetch: answer(404, { error: 'not-found' }) })).toBeNull();
    expect(await fetchStatus({ fetch: async () => { throw new Error('offline'); } })).toBeNull();
    expect(await fetchStatus({ fetch: answer(200, { wifi: 'maybe', internet: true }) })).toBeNull();
    expect(await fetchStatus({ fetch: answer(200, { wifi: 'connected', internet: 'yes' }) })).toBeNull();
    expect(await fetchStatus({ fetch: answer(200, null) })).toBeNull();
  });
});
