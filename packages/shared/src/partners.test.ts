import { expect, it } from 'vitest';
import {
  addPartnerContactSchema,
  importPartnersSchema,
  isContactStale,
  newPartnerSchema,
  partnerChangeSchema,
  partnerNameKey,
  partnerStages,
} from './partners';

const uuid = '11111111-1111-4111-8111-111111111111';

it('validates new organisations with required ask, owner and contact provenance', () => {
  const ok = newPartnerSchema.safeParse({
    requestId: uuid,
    name: '  Nordic  BioLabs Example ',
    ask: '  Venue sponsor for spring meetup  ',
    ownerId: 'member-1',
    contacts: [
      {
        name: '  Soren Example ',
        role: ' Partnerships ',
        email: '  SOREN@EXAMPLE.ORG ',
        source: '  Met at Nordic Bio Summit ',
      },
    ],
  });
  expect(ok.success).toBe(true);
  if (!ok.success) return;
  expect(ok.data).toMatchObject({
    name: 'Nordic BioLabs Example',
    ask: 'Venue sponsor for spring meetup',
    stage: 'lead',
    contacts: [
      {
        name: 'Soren Example',
        role: 'Partnerships',
        email: 'soren@example.org',
        source: 'Met at Nordic Bio Summit',
      },
    ],
  });

  // Missing contact source is refused (AC4 / SECURITY_PRIVACY.md).
  expect(
    newPartnerSchema.safeParse({
      requestId: uuid,
      name: 'Nordic BioLabs Example',
      ask: 'Venue sponsor',
      ownerId: 'member-1',
      contacts: [{ name: 'Soren Example', source: '   ' }],
    }).success,
  ).toBe(false);

  // Unknown fields are refused by strictObject.
  expect(
    newPartnerSchema.safeParse({
      requestId: uuid,
      name: 'Nordic BioLabs Example',
      ask: 'Venue sponsor',
      ownerId: 'member-1',
      extra: 'nope',
    }).success,
  ).toBe(false);
});

it('accepts every pipeline stage and refuses empty patch or unknown fields', () => {
  for (const stage of partnerStages) {
    expect(partnerChangeSchema.safeParse({ stage }).success, stage).toBe(true);
  }
  expect(partnerChangeSchema.safeParse({}).success).toBe(false);
  expect(partnerChangeSchema.safeParse({ stage: 'archived' }).success).toBe(false);
  expect(partnerChangeSchema.safeParse({ stage: 'lead', bogus: 1 }).success).toBe(false);
});

it('requires source and valid optional email when adding a contact or importing rows', () => {
  expect(
    addPartnerContactSchema.safeParse({
      requestId: uuid,
      name: 'Freja Example',
      email: 'not-an-email',
      source: 'Warm intro',
    }).success,
  ).toBe(false);

  expect(
    addPartnerContactSchema.safeParse({
      requestId: uuid,
      name: 'Freja Example',
      email: '',
      source: 'Warm intro',
      lastContactedAt: '2026-12-01',
    }).success,
  ).toBe(true);

  expect(
    importPartnersSchema.safeParse({
      requestId: uuid,
      defaultSource: 'Imported from sponsors.csv on 11 Dec 2026',
      rows: [{ organisation: 'Fjord Therapeutics Example' }],
    }).success,
  ).toBe(true);
});

it('normalises organisation names and flags contacts with no activity for 24 months', () => {
  expect(partnerNameKey('  Nordic   BioLabs ')).toBe(partnerNameKey('nordic biolabs'));
  expect(isContactStale('2024-12-11', '2024-01-01T00:00:00Z', '2026-12-11')).toBe(true);
  expect(isContactStale('2024-12-12', '2024-01-01T00:00:00Z', '2026-12-11')).toBe(false);
  expect(isContactStale(null, '2024-12-10T10:00:00Z', '2026-12-11')).toBe(true);
  expect(isContactStale(null, '2025-01-10T10:00:00Z', '2026-12-11')).toBe(false);
});

it('rejects formula-leading prefixes before trimming across partner and import schemas', () => {
  for (const bad of ['=CMD()', '+1+1', '-1+1', '@SUM(A1)', '\tNordic', '\rNordic', '  =CMD()']) {
    expect(
      importPartnersSchema.safeParse({
        requestId: uuid,
        defaultSource: 'Imported from sponsors.csv',
        rows: [{ organisation: bad }],
      }).success,
      `import organisation ${JSON.stringify(bad)}`,
    ).toBe(false);
    expect(
      importPartnersSchema.safeParse({
        requestId: uuid,
        defaultSource: bad,
        rows: [{ organisation: 'Good Org' }],
      }).success,
      `import defaultSource ${JSON.stringify(bad)}`,
    ).toBe(false);
    expect(
      newPartnerSchema.safeParse({
        requestId: uuid,
        name: bad,
        ask: 'Venue sponsor',
        ownerId: 'member-1',
      }).success,
      `newPartner name ${JSON.stringify(bad)}`,
    ).toBe(false);
    expect(
      addPartnerContactSchema.safeParse({
        requestId: uuid,
        name: 'Freja Example',
        source: bad,
      }).success,
      `addPartnerContact source ${JSON.stringify(bad)}`,
    ).toBe(false);
    expect(
      partnerChangeSchema.safeParse({ ask: bad }).success,
      `partnerChange ask ${JSON.stringify(bad)}`,
    ).toBe(false);
  }
});
