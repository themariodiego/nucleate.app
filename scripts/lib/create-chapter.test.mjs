import { expect, test } from 'vitest';
import {
  chapterCreationArgs,
  formatChapterCreated,
  normalizeEmail,
  parseRemoteOrigin,
} from './create-chapter.mjs';

test('parseRemoteOrigin accepts https origins and http localhost only, rejecting paths, http remotes, and credentials', () => {
  expect(parseRemoteOrigin('https://dk.nucleate.app')).toBe('https://dk.nucleate.app');
  expect(parseRemoteOrigin(' https://dk.nucleate.app/ ')).toBe('https://dk.nucleate.app');
  expect(parseRemoteOrigin('http://localhost:5181')).toBe('http://localhost:5181');
  expect(parseRemoteOrigin('http://127.0.0.1:8787/')).toBe('http://127.0.0.1:8787');
  expect(parseRemoteOrigin('http://dk.nucleate.app')).toBeUndefined();
  expect(parseRemoteOrigin('https://dk.nucleate.app/api')).toBeUndefined();
  expect(parseRemoteOrigin('https://dk.nucleate.app?foo=1')).toBeUndefined();
  expect(parseRemoteOrigin('https://dk.nucleate.app#frag')).toBeUndefined();
  expect(parseRemoteOrigin('https://user:pass@dk.nucleate.app')).toBeUndefined();
  expect(parseRemoteOrigin('not-a-url')).toBeUndefined();
  expect(parseRemoteOrigin('')).toBeUndefined();
});

test('formatChapterCreated prints accurate live-email confirmation for remote deployments and local-outbox confirmation locally', () => {
  const remoteText = formatChapterCreated({
    name: 'Denmark',
    slug: 'denmark',
    country: 'dk',
    lead: 'lead@example-chapter.org',
    origin: 'https://dk.nucleate.app',
    remote: true,
  });
  expect(remoteText).toContain('Created the chapter Denmark at https://dk.nucleate.app/denmark.');
  expect(remoteText).toContain('The invitation email was sent to lead@example-chapter.org.');
  expect(remoteText).not.toContain('outbox');

  const localText = formatChapterCreated({
    name: 'Gamma',
    slug: 'gamma',
    country: 'DK',
    lead: 'lead@nucleate.test',
    origin: 'http://localhost:5181',
    remote: false,
  });
  expect(localText).toContain('Created the chapter Gamma at http://localhost:5181/gamma.');
  expect(localText).toContain(
    'No email leaves this machine: the invitation is in the local app’s outbox.',
  );

  const explicitLocalText = formatChapterCreated({
    name: 'Gamma',
    slug: 'gamma',
    country: 'DK',
    lead: 'lead@nucleate.test',
    origin: 'http://localhost:5181',
    remote: true,
  });
  expect(explicitLocalText).toContain(
    'No email leaves this machine: the invitation is in the local app’s outbox.',
  );
  expect(explicitLocalText).not.toContain('email was sent');
});

test('normalizeEmail trims and lowercases valid addresses and refuses malformed ones without echoing them', () => {
  expect(normalizeEmail('  Lead+Tag@Example-Chapter.org  ', 'MAINTAINER_EMAIL')).toBe(
    'lead+tag@example-chapter.org',
  );

  for (const invalid of [
    '',
    '   ',
    'missing-at-sign.org',
    'two@@example.org',
    'user@nodot',
    'user@.example.org',
    'user@example.org.',
    'user@example..org',
    'has space@example.org',
    'line\nbreak@example.org',
    `${'a'.repeat(65)}@example.org`,
    `a@${'b'.repeat(250)}.org`,
  ]) {
    let message = '';
    try {
      normalizeEmail(invalid, 'MAINTAINER_EMAIL');
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toBe('The MAINTAINER_EMAIL is not a valid email address.');
    if (invalid.trim().length > 0) expect(message).not.toContain(invalid.trim());
  }
});

test('chapterCreationArgs validates and normalizes chapter fields while refusing reserved slugs and invalid countries', () => {
  expect(
    chapterCreationArgs({
      name: '  Nordic Chapter  ',
      slug: ' nordic-1 ',
      country: ' dk ',
      leadEmail: ' Lead@Example-Chapter.org ',
    }),
  ).toEqual({
    name: 'Nordic Chapter',
    slug: 'nordic-1',
    country: 'DK',
    leadEmail: 'lead@example-chapter.org',
  });

  expect(() =>
    chapterCreationArgs({
      name: 'Line\nBreak',
      slug: 'nordic',
      country: 'DK',
      leadEmail: 'lead@example-chapter.org',
    }),
  ).toThrow(/one line/);
  expect(() =>
    chapterCreationArgs({
      name: 'Nordic',
      slug: 'demo',
      country: 'DK',
      leadEmail: 'lead@example-chapter.org',
    }),
  ).toThrow(/reserved/);
  expect(() =>
    chapterCreationArgs({
      name: 'Nordic',
      slug: 'nordic',
      country: 'AQ',
      leadEmail: 'lead@example-chapter.org',
    }),
  ).toThrow(/ISO 3166-1/);
});
