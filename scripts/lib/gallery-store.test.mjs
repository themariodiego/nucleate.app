import { expect, test } from 'vitest';
import { kindOf, placeOf } from './gallery-store.mjs';

test('a file of the gallery is in the gallery’s own bucket', () => {
  for (const name of ['index.html', 'gallery.json', 'na-17/index.html', 'na-17/ac1.mp4']) {
    expect(placeOf(name)).toBe(`/r2/buckets/nucleate-app-evidence/objects/${name}`);
  }
});

test('no name leads out of the gallery’s bucket', () => {
  const api = 'https://api.cloudflare.com/client/v4/accounts/an-account';
  const elsewhere = [
    '../another-bucket/objects/index.html',
    'na-17/../../another-bucket/objects/x.mp4',
    '..',
    './index.html',
    '/index.html',
    'na-17//ac1.mp4',
    'na-17/.hidden',
    'na-17/ac1.mp4?jurisdiction=us',
    'na-17/ac1.mp4#',
    'na-17%2f..%2f..%2fx.mp4',
    'NA-17/ac1.mp4',
    'na 17/ac1.mp4',
    '',
  ];
  for (const name of elsewhere) {
    expect(() => placeOf(name), name).toThrow('is not the name of a file of the gallery');
  }
  // And a name that is let through is an address that stays where it was written.
  const { pathname } = new URL(`${api}${placeOf('na-17/ac1.mp4')}`);
  expect(pathname).toBe(
    '/client/v4/accounts/an-account/r2/buckets/nucleate-app-evidence/objects/na-17/ac1.mp4',
  );
});

test('a browser is told what each file is, and a file of no known kind is not sent', () => {
  expect(kindOf('na-17/ac1.mp4')).toBe('video/mp4');
  expect(kindOf('na-17/ac1.jpg')).toBe('image/jpeg');
  expect(kindOf('index.html')).toBe('text/html; charset=utf-8');
  expect(kindOf('logo.svg')).toBe('image/svg+xml');
  expect(() => kindOf('na-17/notes.txt')).toThrow('The gallery holds no files like');
  // The logotype was a PNG until it came from the brand's vector file: nothing of the gallery is one now.
  expect(() => kindOf('logo.png')).toThrow('The gallery holds no files like "logo.png"');
  expect(() => kindOf('constructor')).toThrow('The gallery holds no files like');
});
