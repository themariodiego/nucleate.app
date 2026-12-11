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

it('flags formula-leading cells, bad emails, unknown stages and missing org names per row', () => {
  const csv = [
    'Organisation,Stage,Contact name,Email',
    '=CMD|evil,Lead,Soren Example,soren@example.org',
    'Valid Org,BadStage,Freja Example,not-an-email',
    ',Lead,,',
    'Good Org,Committed,Ida Example,ida@example.org',
  ].join('\n');
  const parsed = parsePartnersSpreadsheet(csv);
  expect(parsed.ok).toBe(true);
  expect(parsed.validCount).toBe(1);
  expect(parsed.errorCount).toBe(3);
  expect(parsed.rows[0]?.errors).toContain('Cells cannot start with =, + or @.');
  expect(parsed.rows[1]?.errors).toEqual(
    expect.arrayContaining(['Unknown stage “BadStage”.', 'Invalid email “not-an-email”.']),
  );
  expect(parsed.rows[2]?.errors).toContain('Missing organisation name.');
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
