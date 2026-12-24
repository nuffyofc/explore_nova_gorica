import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays, day, isHoliday, spansOn, status } from '../src/hours';

const MALL = 'Mo-Fr 09:00-21:00; Sa 08:00-21:00; Su,PH off; Dec 24 08:00-17:00';
const at = (s: string) => new Date(s); // times below carry the Slovenian offset

describe('opening hours', () => {
  it('weekday, Saturday, Sunday', () => {
    expect(status(MALL, at('2026-12-21T10:00+01:00'))).toEqual({ open: true, until: 1260 });
    expect(status(MALL, at('2026-12-21T08:30+01:00'))).toEqual({ open: false, next: { inDays: 0, at: 540 } });
    expect(status(MALL, at('2026-12-19T08:30+01:00')).open).toBe(true);
    expect(status(MALL, at('2026-12-20T12:00+01:00'))).toEqual({ open: false, next: { inDays: 1, at: 540 } });
  });
  it('holidays beat weekdays, dates beat both', () => {
    expect(status(MALL, at('2026-12-24T16:59+01:00'))).toEqual({ open: true, until: 1020 });
    // Fri 25 and Sat 26 Dec are holidays, Sun 27 is closed, so next is Monday
    expect(status(MALL, at('2026-12-24T17:00+01:00'))).toEqual({ open: false, next: { inDays: 4, at: 540 } });
  });
  it('holiday rule with its own hours', () => {
    const m = "Mo-Sa 07:00-24:00; Su,PH 08:00-23:00";
    expect(spansOn(m, day(2026, 12, 25))).toEqual([[480, 1380]]);
    expect(status(m, at('2026-12-21T23:59+01:00'))).toEqual({ open: true, until: 0 });
  });
  it('runs past midnight', () => {
    expect(status('Fr 22:00-04:00', at('2026-12-19T03:00+01:00'))).toEqual({ open: true, until: 240 });
    expect(status('Fr 22:00-04:00', at('2026-12-19T04:00+01:00')).open).toBe(false);
  });
  it('lunch break, seasons across new year, Easter', () => {
    expect(status('Mo-Fr 10:00-12:00,15:00-17:00', at('2026-12-21T13:00+01:00'))).toEqual({ open: false, next: { inDays: 0, at: 900 } });
    const park = 'Jun-Aug 06:00-21:00; Nov-Mar 08:00-17:00';
    expect(spansOn(park, day(2027, 1, 10))).toEqual([[480, 1020]]);
    expect(spansOn(park, day(2026, 4, 10))).toBeNull();
    expect(spansOn('Su,PH 10:00-13:00; easter off', day(2026, 4, 5))).toEqual([]);
    expect(isHoliday(day(2026, 4, 6)) && isHoliday(day(2026, 5, 24))).toBe(true);
  });
  it('uses Slovenian time in summer and winter', () => {
    expect(status(MALL, at('2026-07-06T07:00Z')).open).toBe(true); // 09:00 CEST
    expect(status(MALL, at('2026-12-21T07:30Z')).open).toBe(false); // 08:30 CET
  });
  it.runIf(existsSync('public/data/places.json'))('reads every place for a whole year', () => {
    const places = JSON.parse(readFileSync('public/data/places.json', 'utf8'));
    for (const p of places) if (p.hours && p.hours !== '24/7') for (let i = 0; i < 366; i++) spansOn(p.hours, addDays(day(2026, 12, 1), i));
    expect(places.length).toBeGreaterThan(25);
  });
});
