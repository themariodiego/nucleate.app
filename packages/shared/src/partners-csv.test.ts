import { expect, it } from 'vitest';
import { parseDelimitedRows, parsePartnersSpreadsheet } from './partners-csv';
import { partnerLimits } from './partners';

it('parses quoted CSV fields with embedded commas and newlines', () => {
  const csv = [
    'Organisation,Ask,Stage,Contact name,Email,Source',
    '"Nordic, BioLabs","Venue sponsor\nfor autumn",In conversation,Soren Example,soren@example.org,"Met at ""Bio Summit"""',
  ].join('\n');
  const parsed = parsePartnersSpreadsheet(csv);
  expect(parsed.ok).toBe(true);
  expect(parsed.organisationCount).toBe(1);
  expect(parsed.contactCount).toBe(1);
  expect(parsed.rows[0]).toMatchObject({
    organisation: 'Nordic, BioLabs',
    ask: 'Venue sponsor\nfor autumn',
    stage: 'in_conversation',
    contactName: 'Soren Example',
    contactEmail: 'soren@example.org',
    contactSource: 'Met at "Bio Summit"',
    errors: [],
  });
});

it('supports semicolon and tab-delimited spreadsheets with UTF-8 BOM', () => {
  const tsv =
    '\uFEFFOrganisation\tContact name\tEmail\nFjord Bio\tFreja Example\tfreja@example.org';
  const parsed = parsePartnersSpreadsheet(tsv);
  expect(parsed.ok).toBe(true);
  expect(parsed.rows[0]).toMatchObject({
    organisation: 'Fjord Bio',
    contactName: 'Freja Example',
    contactEmail: 'freja@example.org',
  });

  const semi = 'Sponsor;Ask\nBaltic Labs;Annual grant';
  expect(parseDelimitedRows(semi)).toEqual([
    ['Sponsor', 'Ask'],
    ['Baltic Labs', 'Annual grant'],
  ]);
});

it('flags formula-leading cells before trimming, bad emails, unknown stages, orphan contact dates and missing org names per row', () => {
  const csv = [
    'Organisation,Stage,Contact name,Email,Last contact',
    '=CMD|evil,Lead,Soren Example,soren@example.org,',
    '"-1+1",Lead,Soren Example,soren@example.org,',
    '"\tLeadingTab",Lead,Soren Example,soren@example.org,',
    '"\rLeadingCR",Lead,Soren Example,soren@example.org,',
    'Valid Org,BadStage,Freja Example,not-an-email,',
    ',Lead,,,',
    'Orphan Date Org,Lead,,,2026-01-15',
    'Good Org,Committed,Ida Example,ida@example.org,2026-02-01',
  ].join('\n');
  const parsed = parsePartnersSpreadsheet(csv);
  expect(parsed.ok).toBe(true);
  expect(parsed.validCount).toBe(1);
  expect(parsed.errorCount).toBe(7);
  expect(parsed.rows[0]?.errors).toContainEqual({ code: 'formulaPrefix' });
  expect(parsed.rows[1]?.errors).toContainEqual({ code: 'formulaPrefix' });
  expect(parsed.rows[2]?.errors).toContainEqual({ code: 'formulaPrefix' });
  expect(parsed.rows[3]?.errors).toContainEqual({ code: 'formulaPrefix' });
  expect(parsed.rows[4]?.errors).toEqual(
    expect.arrayContaining([
      { code: 'unknownStage', value: 'BadStage' },
      { code: 'invalidEmail', value: 'not-an-email' },
    ]),
  );
  expect(parsed.rows[5]?.errors).toContainEqual({ code: 'missingOrganisation' });
  expect(parsed.rows[6]?.errors).toContainEqual({ code: 'missingContactName' });
  expect(parsed.rows[7]?.errors).toEqual([]);
});

it('enforces file size, row count and required organisation column limits', () => {
  expect(parsePartnersSpreadsheet('Organisation\nA', partnerLimits.importBytes + 1).fileError).toBe(
    'tooLarge',
  );
  expect(parsePartnersSpreadsheet('Name,Email\nSoren,soren@example.org').fileError).toBe(
    'missingOrganisationColumn',
  );
  expect(parsePartnersSpreadsheet('Organisation\n').fileError).toBe('empty');
  const many = [
    'Organisation',
    ...Array.from({ length: partnerLimits.importRows + 1 }, (_, i) => `Org ${i}`),
  ].join('\n');
  expect(parsePartnersSpreadsheet(many).fileError).toBe('tooManyRows');
});

it('recognizes snake_case last_contacted_at headers after normalization', () => {
  const csv = [
    'Organisation,Contact name,Source,last_contacted_at',
    'Nordic BioLabs,Soren Example,Bio Summit,2026-03-14',
  ].join('\n');
  const parsed = parsePartnersSpreadsheet(csv);
  expect(parsed.ok).toBe(true);
  expect(parsed.rows[0]).toMatchObject({
    organisation: 'Nordic BioLabs',
    contactName: 'Soren Example',
    contactSource: 'Bio Summit',
    lastContactedAt: '2026-03-14',
    errors: [],
  });
});
