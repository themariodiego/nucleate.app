import { expect, test } from 'vitest';
import { formatChapterCreated, parseRemoteOrigin } from './create-chapter.mjs';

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
