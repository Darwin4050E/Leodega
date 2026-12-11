import { describe, it, expect } from 'vitest';
import { countPending, parseServerDate, sortForManager, waitingLabel } from './inquiryStatus';

describe('parseServerDate', () => {
  it('reads a zone-less backend timestamp as UTC', () => {
    expect(parseServerDate('2026-12-01 09:00:00')?.toISOString()).toBe('2026-12-01T09:00:00.000Z');
  });

  it('keeps an explicit zone', () => {
    expect(parseServerDate('2026-12-01T09:00:00.000000Z')?.toISOString()).toBe('2026-12-01T09:00:00.000Z');
    expect(parseServerDate('2026-12-01T09:00:00-05:00')?.toISOString()).toBe('2026-12-01T14:00:00.000Z');
  });

  it.each([null, undefined, '', 'no es fecha'])('returns null for %s', (value) => {
    expect(parseServerDate(value)).toBeNull();
  });
});

describe('waitingLabel', () => {
  const now = new Date('2026-12-10T12:00:00Z');

  it.each([
    ['2026-12-10 11:59:40', 'Esperando hace un momento'],
    ['2026-12-10 11:15:00', 'Esperando hace 45 min'],
    ['2026-12-10 09:00:00', 'Esperando hace 3 h'],
    ['2026-12-09 11:00:00', 'Esperando hace 1 día'],
    ['2026-12-07 12:00:00', 'Esperando hace 3 días'],
  ])('%s -> %s', (since, label) => {
    expect(waitingLabel(since, now)).toBe(label);
  });

  it('returns null without a date', () => {
    expect(waitingLabel(null, now)).toBeNull();
  });
});

describe('sortForManager', () => {
  const answeredRecent = { id: 1, inquiry_status: 'answered' as const, pending_since: null };
  const pendingNew = { id: 2, inquiry_status: 'pending' as const, pending_since: '2026-12-09 10:00:00' };
  const general = { id: 3, inquiry_status: null, pending_since: null };
  const pendingOld = { id: 4, inquiry_status: 'pending' as const, pending_since: '2026-12-01 10:00:00' };

  it('puts pending inquiries first, oldest wait first, then the rest in API order', () => {
    const input = [answeredRecent, pendingNew, general, pendingOld];

    expect(sortForManager(input).map((c) => c.id)).toEqual([4, 2, 1, 3]);
    // The input is left untouched.
    expect(input.map((c) => c.id)).toEqual([1, 2, 3, 4]);
  });

  it('counts the pending ones', () => {
    expect(countPending([answeredRecent, pendingNew, general, pendingOld])).toBe(2);
  });
});
