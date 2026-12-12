import { expect, it } from 'vitest';
import {
  addPartnerContactLogSchema,
  addPartnerContactSchema,
  daysUntilDate,
  importPartnersSchema,
  isContactStale,
  isNextStepOverdue,
  isRenewalReminderDue,
  newPartnerSchema,
  partnerChangeSchema,
  partnerNameKey,
  partnerStages,
  sortPartnerSummaries,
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
    expect(
      addPartnerContactLogSchema.safeParse({
        requestId: uuid,
        contactDate: '2026-12-11',
        summary: bad,
      }).success,
      `addPartnerContactLog summary ${JSON.stringify(bad)}`,
    ).toBe(false);
  }
});

it('computes overdue next steps, 60-day renewal boundary, and overdue-first list order (NA-68)', () => {
  expect(daysUntilDate('2026-12-11', '2027-02-09')).toBe(60);
  expect(daysUntilDate('2026-12-11', '2027-02-10')).toBe(61);
  expect(daysUntilDate('2026-12-11', '2026-12-11')).toBe(0);
  expect(daysUntilDate('2026-12-11', '2026-12-10')).toBe(-1);

  // Overdue excludes today, null dates, and Lost partners.
  expect(isNextStepOverdue('contacted', '2026-12-10', '2026-12-11')).toBe(true);
  expect(isNextStepOverdue('contacted', '2026-12-11', '2026-12-11')).toBe(false);
  expect(isNextStepOverdue('contacted', null, '2026-12-11')).toBe(false);
  expect(isNextStepOverdue('lost', '2026-12-01', '2026-12-11')).toBe(false);

  // 60-day renewal window applies only to committed partners at 0..60 days.
  expect(isRenewalReminderDue('committed', '2027-02-10', '2026-12-11')).toBe(false); // 61 days
  expect(isRenewalReminderDue('committed', '2027-02-09', '2026-12-11')).toBe(true); // 60 days
  expect(isRenewalReminderDue('committed', '2026-12-11', '2026-12-11')).toBe(true); // 0 days
  expect(isRenewalReminderDue('committed', '2026-12-10', '2026-12-11')).toBe(false); // past
  expect(isRenewalReminderDue('proposal', '2027-01-10', '2026-12-11')).toBe(false); // not committed

  // Overdue items appear first (oldest overdue first), followed by newest updatedAt.
  const ordered = sortPartnerSummaries([
    {
      id: '3',
      name: 'Recent',
      nextStepOverdue: false,
      nextStepDate: '2026-12-20',
      updatedAt: '2026-12-11T12:00:00Z',
    },
    {
      id: '2',
      name: 'Overdue Newer',
      nextStepOverdue: true,
      nextStepDate: '2026-12-09',
      updatedAt: '2026-12-11T10:00:00Z',
    },
    {
      id: '1',
      name: 'Overdue Oldest',
      nextStepOverdue: true,
      nextStepDate: '2026-12-05',
      updatedAt: '2026-12-10T09:00:00Z',
    },
    {
      id: '4',
      name: 'Older Non-Overdue',
      nextStepOverdue: false,
      nextStepDate: null,
      updatedAt: '2026-12-08T08:00:00Z',
    },
  ]);
  expect(ordered.map((item) => item.id)).toEqual(['1', '2', '3', '4']);
});

it('validates next step pairs, commitment support combinations, calendar dates and contact logs', () => {
  // Next step requires both description and valid calendar date, or both cleared.
  expect(
    partnerChangeSchema.safeParse({ nextStep: 'Send deck', nextStepDate: '2026-12-15' }).success,
  ).toBe(true);
  expect(partnerChangeSchema.safeParse({ nextStep: '', nextStepDate: null }).success).toBe(true);
  expect(partnerChangeSchema.safeParse({ nextStep: 'Send deck' }).success).toBe(false);
  expect(partnerChangeSchema.safeParse({ nextStep: 'Send deck', nextStepDate: null }).success).toBe(
    false,
  );
  expect(
    partnerChangeSchema.safeParse({ nextStep: 'Send deck', nextStepDate: '2026-02-30' }).success,
  ).toBe(false);

  // Commitment support combinations.
  expect(
    partnerChangeSchema.safeParse({
      tier: 'Gold',
      supportKind: 'money',
      supportAmountMinor: 2500000,
      supportCurrency: 'DKK',
      supportInKind: '',
      promises: 'Logo and speaking slot',
      renewalDate: '2027-06-01',
    }).success,
  ).toBe(true);
  expect(
    partnerChangeSchema.safeParse({
      supportKind: 'money',
      supportAmountMinor: null,
    }).success,
  ).toBe(false);
  expect(
    partnerChangeSchema.safeParse({
      supportKind: 'in_kind',
      supportAmountMinor: null,
      supportCurrency: null,
      supportInKind: 'Main hall venue',
    }).success,
  ).toBe(true);
  expect(
    partnerChangeSchema.safeParse({
      supportKind: 'in_kind',
      supportAmountMinor: null,
      supportCurrency: 'DKK',
      supportInKind: 'Main hall venue',
    }).success,
  ).toBe(false);
  expect(
    partnerChangeSchema.safeParse({
      supportKind: 'in_kind',
      supportInKind: '',
    }).success,
  ).toBe(false);
  expect(
    partnerChangeSchema.safeParse({
      supportKind: 'both',
      supportAmountMinor: 100000,
      supportInKind: 'Venue and catering',
    }).success,
  ).toBe(true);
  // Partial support fields without supportKind are rejected.
  expect(partnerChangeSchema.safeParse({ supportAmountMinor: 100000 }).success).toBe(false);
  expect(partnerChangeSchema.safeParse({ supportCurrency: 'USD' }).success).toBe(false);
  expect(partnerChangeSchema.safeParse({ supportInKind: 'Venue' }).success).toBe(false);
  expect(partnerChangeSchema.safeParse({ supportAmountMinor: null }).success).toBe(false);

  // Contact log requires valid calendar date and non-empty summary.
  expect(
    addPartnerContactLogSchema.safeParse({
      requestId: uuid,
      contactDate: '2026-12-11',
      summary: 'Confirmed keynote schedule',
    }).success,
  ).toBe(true);
  expect(
    addPartnerContactLogSchema.safeParse({
      requestId: uuid,
      contactDate: '2026-02-30',
      summary: 'Invalid calendar date',
    }).success,
  ).toBe(false);
  expect(
    addPartnerContactLogSchema.safeParse({
      requestId: uuid,
      contactDate: '2026-12-11',
      summary: '   ',
    }).success,
  ).toBe(false);
});
