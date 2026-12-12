import { describe, expect, it } from 'vitest';
import {
  confirmMembersImportSchema,
  importLimits,
  importPastEventsSchema,
  parseMembersImportSpreadsheet,
  parsePastEventsSpreadsheet,
  previewMembersImportSchema,
} from './imports';

describe('parseMembersImportSpreadsheet (AC1)', () => {
  it('parses CSV and TSV files with valid emails and roles, defaulting role to member', () => {
    const tsv = [
      'Email Address\tChapter Role',
      'Astrid.Example@nucleate.test\tCoordinator',
      'emil.example@nucleate.test\t',
      'freja.example@nucleate.test\tlead',
    ].join('\n');

    const result = parseMembersImportSpreadsheet(tsv);
    expect(result.ok).toBe(true);
    expect(result.validCount).toBe(3);
    expect(result.errorCount).toBe(0);
    expect(result.rows.map(({ email, role, errors }) => ({ email, role, errors }))).toEqual([
      { email: 'astrid.example@nucleate.test', role: 'coordinator', errors: [] },
      { email: 'emil.example@nucleate.test', role: 'member', errors: [] },
      { email: 'freja.example@nucleate.test', role: 'lead', errors: [] },
    ]);
  });

  it('marks missing email, invalid email, invalid role, duplicate email and formula prefixes per row', () => {
    const csv = [
      'Email,Role',
      'valid.one@nucleate.test,member',
      'VALID.ONE@nucleate.test,coordinator',
      ',member',
      'not-an-email,lead',
      'bad.role@nucleate.test,director',
      '=HYPERLINK("http://evil")@nucleate.test,member',
      'padded.formula@nucleate.test, +lead',
    ].join('\n');

    const result = parseMembersImportSpreadsheet(csv);
    expect(result.ok).toBe(true);
    expect(result.validCount).toBe(1);
    expect(result.errorCount).toBe(6);
    expect(result.rows.map((r) => r.errors.map((e) => e.code))).toEqual([
      [],
      ['duplicateEmail'],
      ['missingEmail'],
      ['invalidEmail'],
      ['invalidRole'],
      ['formulaPrefix', 'invalidEmail'],
      ['formulaPrefix', 'invalidRole'],
    ]);
  });

  it('ignores prototype-polluting header and role names via Map lookups', () => {
    const csv = [
      '__proto__,constructor,email,role',
      'a,b,safe.member@nucleate.test,toString',
      'c,d,proto.role@nucleate.test,__proto__',
    ].join('\n');

    const result = parseMembersImportSpreadsheet(csv);
    expect(result.ok).toBe(false);
    expect(result.validCount).toBe(0);
    expect(result.errorCount).toBe(2);
    expect(result.rows[0]?.errors).toEqual([{ code: 'invalidRole', value: 'toString' }]);
    expect(result.rows[1]?.errors).toEqual([{ code: 'invalidRole', value: '__proto__' }]);
  });

  it('enforces file size, required column, max file rows, and <= 50 members batch cap', () => {
    expect(
      parseMembersImportSpreadsheet('Email\na@nucleate.test', importLimits.bytes + 1),
    ).toMatchObject({
      ok: false,
      fileError: 'tooLarge',
    });
    expect(parseMembersImportSpreadsheet('Name,Role\nAsta,lead')).toMatchObject({
      ok: false,
      fileError: 'missingEmailColumn',
    });
    expect(parseMembersImportSpreadsheet('Email\n')).toMatchObject({
      ok: false,
      fileError: 'empty',
    });
    const overBatch = [
      'Email',
      ...Array.from({ length: 51 }, (_, i) => `member${i}@nucleate.test`),
    ].join('\n');
    expect(parseMembersImportSpreadsheet(overBatch)).toMatchObject({
      ok: false,
      fileError: 'tooManyMembers',
      validCount: 51,
    });
  });
});

describe('parsePastEventsSpreadsheet (AC2)', () => {
  const today = '2026-12-12';

  it('parses past events with dates, attendance, optional sign-ups, location and notes', () => {
    const csv = [
      'Title,Date,Attendance,Sign-ups,Location,Notes',
      'Autumn Mixer,2026-10-14,48,60,Bio Lab,Great turnout.',
      'Today Seminar,2026-12-12,0,,Main Hall,',
    ].join('\n');

    const result = parsePastEventsSpreadsheet(csv, today);
    expect(result.ok).toBe(true);
    expect(result.validCount).toBe(2);
    expect(result.errorCount).toBe(0);
    expect(result.rows[0]).toMatchObject({
      title: 'Autumn Mixer',
      date: '2026-10-14',
      attendance: 48,
      signups: 60,
      location: 'Bio Lab',
      description: 'Great turnout.',
      errors: [],
    });
    expect(result.rows[1]).toMatchObject({
      title: 'Today Seminar',
      date: '2026-12-12',
      attendance: 0,
      signups: null,
      location: 'Main Hall',
      description: '',
      errors: [],
    });
  });

  it('marks future dates, non-calendar dates, negative/non-integer attendance, and formula prefixes', () => {
    const csv = [
      'Title,Date,Attendance,Sign-ups,Location,Notes',
      'Future Event,2026-12-13,20,,,',
      'Fake Leap Day,2025-02-29,20,,,',
      'Fake Feb 30,2026-02-30,20,,,',
      'Negative Attendance,2026-05-01,-5,,,',
      'Float Attendance,2026-05-01,12.5,abc,,',
      '=Formula Title,2026-05-01,10,,Room 1,Ok',
      'Padded Formula Notes,2026-05-01,10,,Room 1," @SUM(1,2)"',
      ',2026-05-01,,,,',
    ].join('\n');

    const result = parsePastEventsSpreadsheet(csv, today);
    expect(result.ok).toBe(false);
    expect(result.validCount).toBe(0);
    expect(result.errorCount).toBe(8);
    expect(result.rows.map((r) => r.errors.map((e) => e.code))).toEqual([
      ['futureDate'],
      ['invalidDate'],
      ['invalidDate'],
      ['invalidAttendance'],
      ['invalidAttendance', 'invalidSignups'],
      ['formulaPrefix'],
      ['formulaPrefix'],
      ['missingTitle', 'missingAttendance'],
    ]);
  });

  it('rejects missing required columns, prototype header keys, and > 200 rows', () => {
    expect(parsePastEventsSpreadsheet('__proto__,constructor\nx,y', today)).toMatchObject({
      ok: false,
      fileError: 'missingRequiredColumns',
      missingColumns: ['title', 'date', 'attendance'],
    });
    const overLimit = [
      'Title,Date,Attendance',
      ...Array.from({ length: 201 }, (_, i) => `Event ${i},2026-01-01,10`),
    ].join('\n');
    expect(parsePastEventsSpreadsheet(overLimit, today)).toMatchObject({
      ok: false,
      fileError: 'tooManyRows',
    });
  });
});

describe('server-edge strict Zod schemas', () => {
  it('rejects extra keys, duplicate emails, and formula prefixes', () => {
    expect(
      previewMembersImportSchema.safeParse({
        people: [{ email: 'a@nucleate.test', role: 'member' }],
        extra: true,
      }).success,
    ).toBe(false);

    expect(
      confirmMembersImportSchema.safeParse({
        requestId: crypto.randomUUID(),
        people: [
          { email: 'a@nucleate.test', role: 'member' },
          { email: 'A@nucleate.test', role: 'lead' },
        ],
      }).success,
    ).toBe(false);

    expect(
      importPastEventsSchema.safeParse({
        requestId: crypto.randomUUID(),
        events: [{ title: ' =CMD()', date: '2026-01-01', attendance: 10 }],
      }).success,
    ).toBe(false);

    expect(
      importPastEventsSchema.safeParse({
        requestId: crypto.randomUUID(),
        events: [{ title: 'Valid Event', date: '2026-01-01', attendance: 10, extra: 1 }],
      }).success,
    ).toBe(false);
  });
});
