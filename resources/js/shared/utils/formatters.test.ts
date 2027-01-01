import { afterEach, describe, expect, it, vi } from 'vitest';
import { countOf, formatRelativeTime, timesOf } from './formatters';

describe('countOf', () => {
  it('uses the singular only for exactly one', () => {
    expect(countOf(0, 'stack')).toBe('0 stacks');
    expect(countOf(1, 'stack')).toBe('1 stack');
    expect(countOf(2, 'stack')).toBe('2 stacks');
  });

  it('takes the plural form when it is not the noun with an s', () => {
    expect(countOf(1, 'entry', 'entries')).toBe('1 entry');
    expect(countOf(3, 'entry', 'entries')).toBe('3 entries');
    expect(countOf(2, 'service needs', 'services need')).toBe('2 services need');
  });
});

describe('timesOf', () => {
  it('says once for one', () => {
    expect(timesOf(1)).toBe('once');
    expect(timesOf(4)).toBe('4 times');
  });
});

describe('formatRelativeTime', () => {
  afterEach(() => vi.useRealTimers());

  it('counts minutes, hours and days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-10T12:00:00Z'));
    expect(formatRelativeTime('2026-05-10T11:59:30Z')).toBe('just now');
    expect(formatRelativeTime('2026-05-10T11:59:00Z')).toBe('1 minute ago');
    expect(formatRelativeTime('2026-05-10T09:00:00Z')).toBe('3 hours ago');
    expect(formatRelativeTime('2026-05-09T12:00:00Z')).toBe('1 day ago');
  });
});
