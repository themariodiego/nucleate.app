import type { ScheduledEvent } from '@nucleate/shared';

const utc = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const value = (text: string) =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|[\r\n]/g, '\\n')
    .replace(/[,;]/g, '\\$&');
const utf8 = new TextEncoder();

/** RFC 5545 limits a physical line to 75 octets, including its continuation space. */
function fold(line: string) {
  let output = '';
  let used = 0;
  for (const character of line) {
    const length = utf8.encode(character).length;
    if (used + length > 75) {
      output += '\r\n ';
      used = 1;
    }
    output += character;
    used += length;
  }
  return output;
}

export function calendarFile(chapter: string, event: ScheduledEvent) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nucleate//Chapter events//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + encodeURIComponent(chapter) + '/' + encodeURIComponent(event.id) + '@nucleate.app',
    'DTSTAMP:' + utc(event.publishedAt),
    'DTSTART:' + utc(event.startsAt),
    'DTEND:' + utc(event.endsAt),
    'SUMMARY:' + value(event.title),
    'DESCRIPTION:' + value(event.description),
    'LOCATION:' + value(event.location),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}
