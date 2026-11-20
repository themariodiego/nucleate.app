import { expect, it } from 'vitest';
import {
  checkNode,
  checkPackagesAndBrowser,
  checkPnpm,
  checkUnzip,
  checkVideoTools,
  report,
} from './doctor-checks.mjs';

it.each([
  ['22.13.0', true],
  ['22.23.5', true],
  ['24.1.0', true],
  ['22.9.0', false],
  ['20.19.4', false],
])('accepts Node %s: %s', (found, ok) => {
  expect(checkNode(found, '22.13').ok).toBe(ok);
});

it.each([
  ['10.28.0', true],
  ['11.0.0', true],
  ['9.15.4', false],
  [undefined, false],
])('accepts pnpm %s: %s', (found, ok) => {
  expect(checkPnpm(found, '10.28.0').ok).toBe(ok);
});

it('cannot look for the browser before the packages are installed', () => {
  expect(checkPackagesAndBrowser(undefined, () => true)).toMatchObject([{ ok: false }]);
});

it('looks for the browser where Playwright expects it', () => {
  const seen = checkPackagesAndBrowser(
    '/browsers/chromium',
    (path) => path !== '/browsers/chromium',
  );
  expect(seen).toMatchObject([{ ok: true }, { ok: false }]);
});

it('wants an ffmpeg that can make both kinds of video, and ffprobe to read them back', () => {
  const vp9 = ' V....D libvpx-vp9   VP9\n';
  const both = ` V....D libx264   H.264\n${vp9}`;
  expect(checkVideoTools(both, true).map(({ ok }) => ok)).toEqual([true, true]);

  const [withoutH264] = checkVideoTools(vp9, true);
  expect(withoutH264?.ok).toBe(false);
  expect(withoutH264?.what).toContain('ffmpeg with H.264 and VP9');
  expect(withoutH264?.what).toContain('(this machine has one without them)');

  const [ffmpeg, ffprobe] = checkVideoTools(undefined, false);
  expect(ffmpeg?.ok).toBe(false);
  expect(ffmpeg?.what).toContain('(this machine has none)');
  expect(ffmpeg?.fix).toContain('`brew install ffmpeg` on a Mac');
  expect(ffprobe?.ok).toBe(false);
  expect(ffprobe?.what).toContain('ffprobe');
});

it('wants unzip, which opens the trace of a failed browser test', () => {
  expect(checkUnzip(true).ok).toBe(true);
  const missing = checkUnzip(false);
  expect(missing.ok).toBe(false);
  expect(missing.fix).toContain('`apt install unzip`');
  expect(report([missing])).toMatch(/^ {2}missing {2}unzip, .*\n {11}Fix: Install unzip/m);
});

it('says what is missing and how to fix it, in plain words', () => {
  const text = report([checkNode('20.19.4', '22.13'), checkPnpm(undefined, '10.28.0')]);

  expect(text).toContain('missing  Node 22.13 or newer (this machine has 20.19.4)');
  expect(text).toContain('Fix: Install Node 22 from https://nodejs.org');
  expect(text).toContain('missing  pnpm 10 or newer (this machine has none)');
  expect(text).toContain('Fix: Run `npm install --global pnpm@10.28.0`.');
  expect(text).toContain('Fix what is missing, then run `pnpm app:doctor` again.');
});

it('says so when nothing is missing', () => {
  expect(report([checkNode('22.23.5', '22.13')])).toContain(
    'Everything this project needs is here.',
  );
});
