import ICAL from 'ical.js';
import { expect, it } from 'vitest';
import { calendarFile } from './calendar';

it('round trips UTF-8, text delimiters and newlines in one RFC 5545 event', () => {
  const event = {
    id: 'welcome',
    title: 'Coffee ☕️'.repeat(16),
    description: 'First, tea; then \\coffee.\r\nNext line.',
    location: 'Commons, room 2',
    audience: 'Members',
    startsAt: '2026-03-29T00:30:00.000Z',
    endsAt: '2026-03-29T01:30:00.000Z',
    publishedAt: '2026-03-20T13:00:00.000Z',
    placesLeft: 3,
  };
  const file = calendarFile('alpha', event);
  expect(file.endsWith('\r\n')).toBe(true);
  for (const line of file.split('\r\n')) {
    expect(line).not.toMatch(/[\r\n]/);
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  }
  const calendar = new ICAL.Component(ICAL.parse(file));
  const parsed = new ICAL.Event(calendar.getFirstSubcomponent('vevent'));
  expect(parsed.uid).toBe(new ICAL.Event(new ICAL.Component(ICAL.parse(calendarFile('alpha', event))).getFirstSubcomponent('vevent')).uid);
  expect(calendarFile('beta', event)).not.toContain('UID:' + parsed.uid + '\r\n');
  expect(parsed.summary).toBe(event.title);
  expect(parsed.location).toBe(event.location);
  expect(parsed.description).toBe(event.description.replace('\r\n', '\n'));
  expect(parsed.startDate.toJSDate().toISOString()).toBe(event.startsAt);
  expect(parsed.endDate.toJSDate().toISOString()).toBe(event.endsAt);
  expect(parsed.component.getFirstPropertyValue('dtstamp')?.toString()).toBe('2026-03-20T13:00:00Z');
});
