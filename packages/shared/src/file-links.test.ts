import { describe, expect, it } from 'vitest';
import {
  classifyFileLink,
  defaultFileLinkTitle,
  fileLinkLimits,
  fileLinkTitleSchema,
  fileLinkUrlSchema,
  isSafeFileLink,
  newFileLinkSchema,
  updateFileLinkSchema,
} from './file-links';

describe('file-links validation and classification', () => {
  it('accepts valid http and https links and rejects unsafe schemes, control chars and oversized URLs', () => {
    expect(isSafeFileLink('https://docs.google.com/document/d/abc123/edit')).toBe(true);
    expect(isSafeFileLink('http://example.com/brief.pdf')).toBe(true);
    expect(isSafeFileLink('  https://drive.google.com/file/d/xyz/view  ')).toBe(true);

    const rejected = [
      '',
      '   ',
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'blob:https://example.com/123',
      'file:///etc/passwd',
      'vbscript:msgbox(1)',
      'ftp://example.com/file',
      'docs.google.com/document/d/abc',
      'https://example.com/a\nb',
      'https://example.com/a\u0000b',
      'https://example.com/a b',
      `https://example.com/${'a'.repeat(fileLinkLimits.url)}`,
    ];
    for (const url of rejected) {
      expect(isSafeFileLink(url), url).toBe(false);
      expect(fileLinkUrlSchema.safeParse(url).success, url).toBe(false);
    }
  });

  it('classifies Google Docs, Sheets, Slides and Drive strictly by exact hostname and pathname', () => {
    expect(classifyFileLink('https://docs.google.com/document/d/123/edit')).toBe('google_doc');
    expect(classifyFileLink('https://docs.google.com/a/example.org/document/d/123/edit')).toBe(
      'google_doc',
    );
    expect(classifyFileLink('https://docs.google.com/spreadsheets/d/123/edit#gid=0')).toBe(
      'google_sheet',
    );
    expect(classifyFileLink('https://docs.google.com/a/example.org/spreadsheets/d/123/edit')).toBe(
      'google_sheet',
    );
    expect(classifyFileLink('https://docs.google.com/presentation/d/123/edit')).toBe(
      'google_slides',
    );
    expect(classifyFileLink('https://docs.google.com/a/example.org/presentation/d/123/edit')).toBe(
      'google_slides',
    );
    expect(classifyFileLink('https://drive.google.com/drive/folders/123')).toBe('google_drive');
    expect(classifyFileLink('https://drive.google.com/file/d/123/view')).toBe('google_drive');
    expect(classifyFileLink('https://DOCS.GOOGLE.COM/Document/d/123/edit')).toBe('google_doc');

    // Spoofed hostnames and non-workspace paths stay generic links.
    const spoofed = [
      'https://evil.com/docs.google.com/document/d/123',
      'https://evil.com/drive.google.com/file/d/123',
      'https://docs.google.com.evil.com/document/d/123',
      'https://drive.google.com.evil.com/drive/folders/123',
      'https://notdocs.google.com/document/d/123',
      'https://docs.google.com/forms/d/123/viewform',
      'https://docs.google.com/documentary/123',
      'https://www.example.org/notes',
    ];
    for (const url of spoofed) {
      expect(classifyFileLink(url), url).toBe('link');
    }
  });

  it('produces sensible editable default titles without network fetches', () => {
    expect(defaultFileLinkTitle('https://docs.google.com/document/d/123/edit')).toBe('Google Doc');
    expect(defaultFileLinkTitle('https://docs.google.com/spreadsheets/d/123/edit')).toBe(
      'Google Sheet',
    );
    expect(defaultFileLinkTitle('https://docs.google.com/presentation/d/123/edit')).toBe(
      'Google Slides',
    );
    expect(defaultFileLinkTitle('https://drive.google.com/drive/folders/123')).toBe('Google Drive');
    expect(defaultFileLinkTitle('https://www.example.org/docs/guide')).toBe('example.org');
    expect(defaultFileLinkTitle('https://notes.example.org/plan')).toBe('notes.example.org');
    expect(defaultFileLinkTitle('javascript:alert(1)')).toBe('');
  });

  it('validates titles and rejects extra keys on strict request schemas', () => {
    expect(fileLinkTitleSchema.parse('  Weekly   agenda  ')).toBe('Weekly agenda');
    expect(fileLinkTitleSchema.safeParse('   ').success).toBe(false);
    expect(fileLinkTitleSchema.safeParse('a'.repeat(fileLinkLimits.title + 1)).success).toBe(false);
    expect(fileLinkTitleSchema.safeParse('Bad\u0000title').success).toBe(false);

    expect(
      newFileLinkSchema.safeParse({
        clientId: '11111111-1111-4111-8111-111111111111',
        url: 'https://docs.google.com/document/d/123/edit',
        title: 'Meeting notes',
        extra: true,
      }).success,
    ).toBe(false);

    expect(updateFileLinkSchema.safeParse({ title: 'Renamed', extra: 'no' }).success).toBe(false);
    expect(updateFileLinkSchema.parse({ title: 'Renamed' })).toEqual({ title: 'Renamed' });
  });
});
