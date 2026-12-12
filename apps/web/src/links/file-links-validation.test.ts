import { fileLinkKinds, fileLinkLimits } from '@nucleate/shared/file-links';
import { expect, it } from 'vitest';
import { fileLinkWords } from '../text/file-links';
import { titleErrorOf, urlErrorOf } from './file-links-validation';

it('returns inline error copy for unsafe or malformed URLs and accepts http(s) links', () => {
  expect(urlErrorOf('https://docs.google.com/document/d/abc/edit')).toBeUndefined();
  expect(urlErrorOf('http://example.org/file.pdf')).toBeUndefined();
  for (const bad of [
    '',
    'javascript:alert(1)',
    'data:text/html,hi',
    'file:///etc/passwd',
    'docs.google.com/document/d/abc',
  ]) {
    expect(urlErrorOf(bad), bad).toBe(fileLinkWords.errors.badUrl);
  }
});

it('validates editable link titles and provides labels for every link kind', () => {
  expect(titleErrorOf('Meeting notes')).toBeUndefined();
  expect(titleErrorOf('  ')).toBe(fileLinkWords.errors.missingTitle);
  expect(titleErrorOf('a'.repeat(fileLinkLimits.title + 1))).toBe(
    fileLinkWords.errors.titleTooLong,
  );
  expect(titleErrorOf('Bad\u0000title')).toBe(fileLinkWords.errors.missingTitle);
  for (const kind of fileLinkKinds) {
    expect(fileLinkWords.kinds[kind]).toBeTruthy();
  }
});
