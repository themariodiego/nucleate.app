import { firstInstantOfDate, notificationsSchema } from '@nucleate/shared';
import {
  importPartnersResultSchema,
  partnerDetailSchema,
  partnerStages,
  partnersListSchema,
} from '@nucleate/shared/partners';
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import { demoChapters } from '../demo/demo-data';
import worker from '../index';

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const json = { 'Content-Type': 'application/json' };
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

const ask = (path: string, { headers, ...init }: Asked = {}) =>
  worker.fetch(
    new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } }),
    env,
  );
const cookieOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';

async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}`;
  const me = await (
    await ask(`${at}/me`, { headers })
  ).json<{
    member: { id: string; onPartnershipsTeam: boolean };
  }>();
  const expected = { 'X-Expected-Member': me.member.id };
  const send = (method: string, path: string, body?: unknown, extra?: Record<string, string>) =>
    ask(`${at}${path}`, {
      method,
      headers: { ...headers, ...expected, ...(body !== undefined ? json : {}), ...extra },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  return {
    id: me.member.id,
    onPartnershipsTeam: me.member.onPartnershipsTeam,
    list: (extra?: Record<string, string>) => send('GET', '/partners', undefined, extra),
    detail: (id: string, extra?: Record<string, string>) =>
      send('GET', `/partners/${id}`, undefined, extra),
    create: (body: unknown, extra?: Record<string, string>) =>
      send('POST', '/partners', body, extra),
    update: (id: string, body: unknown, extra?: Record<string, string>) =>
      send('PATCH', `/partners/${id}`, body, extra),
    addContact: (id: string, body: unknown, extra?: Record<string, string>) =>
      send('POST', `/partners/${id}/contacts`, body, extra),
    deleteContact: (id: string, contactId: string, extra?: Record<string, string>) =>
      send('DELETE', `/partners/${id}/contacts/${contactId}`, undefined, extra),
    addContactLog: (id: string, body: unknown, extra?: Record<string, string>) =>
      send('POST', `/partners/${id}/contact-logs`, body, extra),
    importRows: (body: unknown, extra?: Record<string, string>) =>
      send('POST', '/partners/import', body, extra),
    notifications: (unread = false) =>
      send('GET', unread ? '/notifications?unread=1' : '/notifications'),
    unreadCount: () => send('GET', '/notifications/count'),
    openNotification: (id: string) =>
      send('POST', `/notifications/${id}/read`, { expectedMember: me.member.id }),
    daysPass: (days: number) =>
      ask(`/api/demo/c/${chapter}/days-pass`, {
        method: 'POST',
        headers: { ...headers, ...seed, ...json },
        body: JSON.stringify({ days }),
      }),
    raw: send,
  };
}

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions; DELETE FROM outbox');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('allows leads and Partnerships team members, and refuses every other role with 404', async () => {
  // In Alpha demo data: Asta (lead, on Partnerships), Agnes (member3, on Partnerships),
  // Aksel (coordinator, NOT on Partnerships), Alma (member1, NOT on Partnerships).
  const [asta, agnes, aksel, alma] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.member3'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
  ]);
  expect(asta.onPartnershipsTeam).toBe(true);
  expect(agnes.onPartnershipsTeam).toBe(true);
  expect(aksel.onPartnershipsTeam).toBe(false);
  expect(alma.onPartnershipsTeam).toBe(false);

  // Agnes (Partnerships team member) creates an organisation.
  const created = await agnes.create({
    requestId: crypto.randomUUID(),
    name: 'Nordic BioLabs Example',
    ask: 'Venue sponsorship for winter meetup',
    ownerId: agnes.id,
    stage: 'lead',
    contacts: [
      {
        name: 'Soren Example',
        role: 'Head of Partnerships',
        email: 'soren@example.org',
        source: 'Met at Nordic Biotech Summit',
      },
    ],
  });
  expect(created.status).toBe(200);
  const detail = partnerDetailSchema.parse(await created.json());
  expect(detail.partner.name).toBe('Nordic BioLabs Example');
  expect(detail.partner.contacts).toHaveLength(1);
  expect(detail.partner.contacts[0]?.source).toBe('Met at Nordic Biotech Summit');

  // Lead sees it too.
  const leadList = await asta.list();
  expect(leadList.status).toBe(200);
  expect(partnersListSchema.parse(await leadList.json()).partners).toHaveLength(1);

  // Non-partnerships coordinator and member receive 404 on every route.
  const partnerId = detail.partner.id;
  const contactId = detail.partner.contacts[0]?.id ?? '';
  for (const outsider of [aksel, alma]) {
    expect((await outsider.list()).status).toBe(404);
    expect((await outsider.detail(partnerId)).status).toBe(404);
    expect(
      (
        await outsider.create({
          requestId: crypto.randomUUID(),
          name: 'Blocked Org',
          ask: 'No access',
          ownerId: asta.id,
        })
      ).status,
    ).toBe(404);
    expect((await outsider.update(partnerId, { stage: 'contacted' })).status).toBe(404);
    expect(
      (
        await outsider.addContact(partnerId, {
          requestId: crypto.randomUUID(),
          name: 'No Access',
          source: 'None',
        })
      ).status,
    ).toBe(404);
    expect((await outsider.deleteContact(partnerId, contactId)).status).toBe(404);
    expect(
      (
        await outsider.importRows({
          requestId: crypto.randomUUID(),
          defaultSource: 'Blocked',
          rows: [{ organisation: 'Blocked Import' }],
        })
      ).status,
    ).toBe(404);
  }

  // Wrong X-Expected-Member returns 412.
  expect((await agnes.list({ 'X-Expected-Member': asta.id })).status).toBe(412);
});

it('moves an organisation through all six stages, enforces idempotency and hard-deletes contacts', async () => {
  const [asta, agnes] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member3')]);
  const reqId = crypto.randomUUID();
  const payload = {
    requestId: reqId,
    name: 'Scandi Diagnostics Example',
    ask: 'Annual chapter grant',
    ownerId: agnes.id,
    stage: 'lead',
    contacts: [
      {
        name: 'Freja Example',
        role: 'Community Lead',
        email: 'freja@example.org',
        source: 'Warm intro from mentor',
      },
    ],
  };

  // Retrying with the same requestId is idempotent and returns the same server-generated ID.
  const first = partnerDetailSchema.parse(await (await agnes.create(payload)).json());
  const replay = partnerDetailSchema.parse(await (await agnes.create(payload)).json());
  expect(replay.partner.id).toBe(first.partner.id);
  expect(replay.partner.contacts).toHaveLength(1);

  // Duplicate organisation name with a new requestId is refused with 409 duplicate.
  const dup = await asta.create({
    ...payload,
    requestId: crypto.randomUUID(),
    name: '  scandi diagnostics example ',
  });
  expect(dup.status).toBe(409);
  expect(await dup.json()).toEqual({ refused: 'duplicate' });

  // Move through every stage.
  for (const stage of partnerStages) {
    const moved = await agnes.update(first.partner.id, { stage });
    expect(moved.status).toBe(200);
    expect(partnerDetailSchema.parse(await moved.json()).partner.stage).toBe(stage);
  }

  // Add a second contact and hard-delete the first contact completely from SQLite.
  const added = partnerDetailSchema.parse(
    await (
      await agnes.addContact(first.partner.id, {
        requestId: crypto.randomUUID(),
        name: 'Mikkel Example',
        role: 'VP',
        email: 'mikkel@example.org',
        source: 'BioTech Meetup',
      })
    ).json(),
  );
  expect(added.partner.contacts).toHaveLength(2);
  const removedId = first.partner.contacts[0]?.id ?? '';
  const deleted = await agnes.deleteContact(first.partner.id, removedId);
  expect(deleted.status).toBe(200);
  expect(
    partnerDetailSchema.parse(await deleted.json()).partner.contacts.map((c) => c.name),
  ).toEqual(['Mikkel Example']);

  // Verify the row is completely gone from SQLite (true hard delete, no soft-delete residue).
  const alpha = demoChapters.find((c) => c.slug === 'alpha');
  if (!alpha) throw new Error('Alpha demo chapter missing');
  const remaining = await runInDurableObject(env.CHAPTER.getByName(alpha.id), (_, { storage }) =>
    storage.sql.exec('SELECT id, name FROM partner_contacts').toArray(),
  );
  expect(remaining).toHaveLength(1);
  expect(remaining[0]).toMatchObject({ name: 'Mikkel Example' });
});

it('imports spreadsheets idempotently, flags contacts stale at 24 months, and unassigns removed owners', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-11T12:00:00Z'));
  const [asta, agnes] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member3')]);
  const importId = crypto.randomUUID();
  const body = {
    requestId: importId,
    defaultSource: 'Imported from sponsors.csv on 11 Dec 2026',
    rows: [
      {
        organisation: 'Fjord Therapeutics Example',
        ask: 'Keynote and venue',
        stage: 'lead',
        ownerId: agnes.id,
        contactName: 'Ida Example',
        contactRole: 'Director',
        contactEmail: 'ida@example.org',
        contactSource: 'Nordic Summit',
        lastContactedAt: '2024-12-11',
      },
      {
        organisation: 'Fjord Therapeutics Example',
        ask: 'Keynote and venue',
        stage: 'lead',
        contactName: 'Oskar Example',
        contactRole: 'Events',
        contactEmail: 'oskar@example.org',
        contactSource: '',
        lastContactedAt: '2026-10-01',
      },
    ],
  };

  const imported = importPartnersResultSchema.parse(await (await agnes.importRows(body)).json());
  expect(imported).toMatchObject({
    organisationsAdded: 1,
    organisationsUpdated: 0,
    contactsAdded: 2,
  });
  // Idempotent retry does not duplicate contacts.
  const replay = importPartnersResultSchema.parse(await (await agnes.importRows(body)).json());
  expect(replay.contactsAdded).toBe(2);
  expect(replay.partners).toHaveLength(1);
  expect(replay.partners[0]?.contactCount).toBe(2);
  expect(replay.partners[0]?.staleContactCount).toBe(1);

  const orgId = replay.partners[0]?.id ?? '';
  const detail = partnerDetailSchema.parse(await (await asta.detail(orgId)).json());
  const ida = detail.partner.contacts.find((c) => c.name === 'Ida Example');
  const oskar = detail.partner.contacts.find((c) => c.name === 'Oskar Example');
  expect(ida?.flaggedForDeletion).toBe(true);
  expect(oskar?.flaggedForDeletion).toBe(false);
  expect(oskar?.source).toBe('Imported from sponsors.csv on 11 Dec 2026');

  // Removing Agnes from the chapter unassigns her ownership cleanly without losing the partner.
  const removed = await asta.raw('PATCH', `/people/${agnes.id}`, { status: 'removed' });
  expect(removed.status).toBe(200);
  const afterRemove = partnerDetailSchema.parse(await (await asta.detail(orgId)).json());
  expect(afterRemove.partner.owner).toBeNull();
  expect(afterRemove.partner.contacts).toHaveLength(2);
});

it('rejects bad input with 400, oversized imports with 413, ineligible owners with 409 noOwner, and scopes idempotency keys cleanly', async () => {
  const [asta, agnes, alma] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.member3'),
    signedIn('alpha.member1'),
  ]);

  // 400 on formula-leading payloads, bad email, empty patch, and empty import rows.
  expect(
    (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: '=CMD()',
        ask: 'Venue',
        ownerId: agnes.id,
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await agnes.importRows({
        requestId: crypto.randomUUID(),
        defaultSource: 'Imported from sponsors.csv',
        rows: [{ organisation: '\tLeadingTab' }],
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await agnes.importRows({
        requestId: crypto.randomUUID(),
        defaultSource: 'Imported from sponsors.csv',
        rows: [],
      })
    ).status,
  ).toBe(400);

  // 413 on oversized /import payload (> 500 KB).
  const huge = await agnes.raw('POST', '/partners/import', {
    requestId: crypto.randomUUID(),
    defaultSource: 'Oversized file',
    rows: [{ organisation: 'Oversized Org', ask: 'x'.repeat(510_000) }],
  });
  expect(huge.status).toBe(413);

  // 409 noOwner when assigning an active member outside the Partnerships team (Alma).
  const badOwnerCreate = await agnes.create({
    requestId: crypto.randomUUID(),
    name: 'No Owner Org',
    ask: 'Venue',
    ownerId: alma.id,
  });
  expect(badOwnerCreate.status).toBe(409);
  expect(await badOwnerCreate.json()).toEqual({ refused: 'noOwner' });

  // Create two partners cleanly; also verify empty patch returns 400 and bad owner patch returns 409 noOwner.
  const sharedReqId = crypto.randomUUID();
  const orgA = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: sharedReqId,
        name: 'Org Alpha Example',
        ask: 'Keynote',
        ownerId: agnes.id,
      })
    ).json(),
  );
  const orgB = partnerDetailSchema.parse(
    await (
      await asta.create({
        requestId: crypto.randomUUID(),
        name: 'Org Beta Example',
        ask: 'Grant',
        ownerId: asta.id,
      })
    ).json(),
  );
  expect((await agnes.update(orgA.partner.id, {})).status).toBe(400);
  const badOwnerPatch = await agnes.update(orgA.partner.id, { ownerId: alma.id });
  expect(badOwnerPatch.status).toBe(409);
  expect(await badOwnerPatch.json()).toEqual({ refused: 'noOwner' });

  // Reusing the same requestId across different kinds (create vs contact) does not collide or crash.
  const contactPayload = {
    requestId: sharedReqId,
    name: 'Klara Example',
    role: 'Partnerships',
    email: 'klara@example.org',
    source: 'Nordic Summit',
  };
  const firstContact = await agnes.addContact(orgA.partner.id, contactPayload);
  expect(firstContact.status).toBe(200);
  expect(partnerDetailSchema.parse(await firstContact.json()).partner.contacts).toHaveLength(1);

  // Replaying addPartnerContact on the same partner is idempotent (still 1 contact).
  const replaySame = await agnes.addContact(orgA.partner.id, contactPayload);
  expect(replaySame.status).toBe(200);
  expect(partnerDetailSchema.parse(await replaySame.json()).partner.contacts).toHaveLength(1);

  // Replaying the same contact requestId against a DIFFERENT partner is cleanly rejected (404).
  const replayOther = await agnes.addContact(orgB.partner.id, contactPayload);
  expect(replayOther.status).toBe(404);
  const orgBDetail = partnerDetailSchema.parse(await (await asta.detail(orgB.partner.id)).json());
  expect(orgBDetail.partner.contacts).toHaveLength(0);

  // Backfilling ask on a subsequent row for a newly created org in the same import works cleanly.
  const backfill = importPartnersResultSchema.parse(
    await (
      await agnes.importRows({
        requestId: crypto.randomUUID(),
        defaultSource: 'Imported from backfill.csv',
        rows: [
          { organisation: 'Backfill Bio Example', ask: '', contactName: 'First Contact' },
          {
            organisation: 'Backfill Bio Example',
            ask: 'Backfilled annual sponsorship',
            contactName: 'Second Contact',
          },
        ],
      })
    ).json(),
  );
  expect(backfill.organisationsAdded).toBe(1);
  expect(backfill.organisationsUpdated).toBe(0);
  const backfilledOrg = backfill.partners.find((p) => p.name === 'Backfill Bio Example');
  expect(backfilledOrg?.ask).toBe('Backfilled annual sponsorship');
  expect(backfilledOrg?.contactCount).toBe(2);
});

it('records commitment details for committed partners and refuses them on non-committed stages (NA-68 AC1)', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-11T12:00:00Z'));
  const agnes = await signedIn('alpha.member3');

  const created = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Nordic BioLabs Example',
        ask: 'Symposium sponsorship',
        ownerId: agnes.id,
        stage: 'proposal',
      })
    ).json(),
  );
  const partnerId = created.partner.id;

  // Commitment fields are refused while not Committed (409 notCommitted).
  const refused = await agnes.update(partnerId, {
    tier: 'Gold',
    supportKind: 'money',
    supportAmountMinor: 2500000,
    promises: 'Logo on banner',
    renewalDate: '2094-06-01',
  });
  expect(refused.status).toBe(409);
  expect(await refused.json()).toEqual({ refused: 'notCommitted' });

  // Moving to Committed and recording tier, both money and in-kind support, promises and renewal date.
  const committed = partnerDetailSchema.parse(
    await (
      await agnes.update(partnerId, {
        stage: 'committed',
        tier: 'Gold',
        supportKind: 'both',
        supportAmountMinor: 2500000,
        supportInKind: 'Main venue for 100 people',
        promises: 'Logo on event page and two keynote slots',
        renewalDate: '2094-06-01',
      })
    ).json(),
  );
  expect(committed.partner).toMatchObject({
    stage: 'committed',
    tier: 'Gold',
    supportKind: 'both',
    supportAmountMinor: 2500000,
    supportCurrency: committed.currency,
    supportInKind: 'Main venue for 100 people',
    promises: 'Logo on event page and two keynote slots',
    renewalDate: '2094-06-01',
    renewalSoon: false,
  });

  // Switching to in-kind only clears money amount and currency cleanly.
  const inKind = partnerDetailSchema.parse(
    await (
      await agnes.update(partnerId, {
        supportKind: 'in_kind',
        supportAmountMinor: null,
        supportCurrency: null,
        supportInKind: 'Lab tour and catering',
      })
    ).json(),
  );
  expect(inKind.partner).toMatchObject({
    supportKind: 'in_kind',
    supportAmountMinor: null,
    supportCurrency: null,
    supportInKind: 'Lab tour and catering',
  });

  // Partial support patches without supportKind and in_kind with non-null currency are rejected (400).
  expect((await agnes.update(partnerId, { supportAmountMinor: 50000 })).status).toBe(400);
  expect((await agnes.update(partnerId, { supportCurrency: 'USD' })).status).toBe(400);
  expect((await agnes.update(partnerId, { supportInKind: 'Catering only' })).status).toBe(400);
  expect(
    (
      await agnes.update(partnerId, {
        supportKind: 'in_kind',
        supportAmountMinor: null,
        supportCurrency: 'DKK',
        supportInKind: 'Lab tour and catering',
      })
    ).status,
  ).toBe(400);
});

it('lists overdue next steps first, notifies the owner once, and triggers 60-day renewal reminders on boundary (NA-68 AC2 & AC3)', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-11T12:00:00Z'));
  const agnes = await signedIn('alpha.member3');
  const alpha = demoChapters.find((c) => c.slug === 'alpha');
  if (!alpha) throw new Error('Alpha demo chapter missing');
  const store = env.CHAPTER.getByName(alpha.id);

  // Create three partners: upcoming, overdue (2 days ago), more overdue (5 days ago), and a Lost overdue one.
  const upcoming = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Upcoming Bio Example',
        ask: 'Mentors',
        ownerId: agnes.id,
        stage: 'contacted',
        nextStep: 'Send agenda',
        nextStepDate: '2093-12-20',
      })
    ).json(),
  );
  const overdueRecent = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Overdue Recent Example',
        ask: 'Speakers',
        ownerId: agnes.id,
        stage: 'in_conversation',
        nextStep: 'Follow up on speaker',
        nextStepDate: '2093-12-09',
      })
    ).json(),
  );
  const overdueOldest = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Overdue Oldest Example',
        ask: 'Venue',
        ownerId: agnes.id,
        stage: 'proposal',
        nextStep: 'Confirm floor plan',
        nextStepDate: '2093-12-06',
      })
    ).json(),
  );
  const lostPartner = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Lost Partner Example',
        ask: 'Grant',
        ownerId: agnes.id,
        stage: 'lost',
        nextStep: 'Archived follow-up',
        nextStepDate: '2093-12-01',
      })
    ).json(),
  );

  // Overdue partners appear first (oldest overdue first), excluding Lost.
  const listed = partnersListSchema.parse(await (await agnes.list()).json());
  expect(listed.partners.map((p) => p.name)).toEqual([
    'Overdue Oldest Example',
    'Overdue Recent Example',
    'Lost Partner Example',
    'Upcoming Bio Example',
  ]);
  expect(listed.partners.map((p) => p.nextStepOverdue)).toEqual([true, true, false, false]);
  expect(upcoming.partner.nextStepOverdue).toBe(false);
  expect(lostPartner.partner.nextStepOverdue).toBe(false);

  // Owner Agnes got exactly two overdue notifications (not for Lost, not for Upcoming).
  const initialNotices = notificationsSchema.parse(await (await agnes.notifications(true)).json());
  const overdueNotices = initialNotices.notifications.filter(
    (n) => n.kind === 'partner-next-step-overdue',
  );
  expect(overdueNotices).toHaveLength(2);
  expect(overdueNotices.map((n) => n.subject.id).sort()).toEqual(
    [overdueOldest.partner.id, overdueRecent.partner.id].sort(),
  );
  expect(await (await agnes.unreadCount()).json()).toEqual({ count: 2 });

  // Running the alarm again at the same time does NOT duplicate overdue reminders.
  await runDurableObjectAlarm(store);
  const afterRepeatWake = notificationsSchema.parse(await (await agnes.notifications()).json());
  expect(
    afterRepeatWake.notifications.filter((n) => n.kind === 'partner-next-step-overdue'),
  ).toHaveLength(2);

  // Opening one notification marks it read and returns the partner target.
  const firstNoticeId = overdueNotices[0]?.id ?? '';
  const opened = await agnes.openNotification(firstNoticeId);
  expect(opened.status).toBe(200);
  expect(await opened.json()).toEqual({
    subject: { kind: 'partner', id: overdueNotices[0]?.subject.id },
  });
  expect(await (await agnes.unreadCount()).json()).toEqual({ count: 1 });

  // AC3: Committed partner with renewal 61 days away (2094-02-10 from 2093-12-11) gets NO reminder yet.
  const committed = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Renewal Sponsor Example',
        ask: 'Annual sponsorship',
        ownerId: agnes.id,
        stage: 'committed',
      })
    ).json(),
  );
  const setRenewal = await agnes.update(committed.partner.id, {
    tier: 'Silver',
    supportKind: 'money',
    supportAmountMinor: 1500000,
    promises: 'Quarterly update',
    renewalDate: '2094-02-10', // 61 days from 2093-12-11
  });
  expect(setRenewal.status).toBe(200);
  const at61 = notificationsSchema.parse(await (await agnes.notifications()).json());
  expect(at61.notifications.filter((n) => n.kind === 'partner-renewal-soon')).toHaveLength(0);

  // Advance clock 1 day to 2093-12-12 (60 days before 2094-02-10) and wake alarm -> reminder fires ONCE.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-12T00:05:00Z'));
  await runDurableObjectAlarm(store);
  await runDurableObjectAlarm(store); // idempotent repeat wake
  const at60 = notificationsSchema.parse(await (await agnes.notifications()).json());
  const renewals = at60.notifications.filter((n) => n.kind === 'partner-renewal-soon');
  expect(renewals).toHaveLength(1);
  expect(renewals[0]).toMatchObject({
    kind: 'partner-renewal-soon',
    dueDate: '2094-02-10',
    subject: { kind: 'partner', id: committed.partner.id, title: 'Renewal Sponsor Example' },
  });

  // Updating renewal date to next year resets deduplication so next year's 60-day reminder fires too.
  await agnes.update(committed.partner.id, { renewalDate: '2095-02-10' });
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2094-12-12T00:05:00Z'));
  await runDurableObjectAlarm(store);
  // Sessions expire after 30 idle days, so sign in afresh after jumping forward one year.
  const [astaNext, agnesNext, almaNext] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.member3'),
    signedIn('alpha.member1'),
  ]);
  const nextYear = notificationsSchema.parse(await (await agnesNext.notifications()).json());
  const nextYearRenewals = nextYear.notifications.filter((n) => n.kind === 'partner-renewal-soon');
  expect(nextYearRenewals.some((n) => n.dueDate === '2095-02-10')).toBe(true);

  // Non-partnerships member Alma receives NO partner notifications.
  const almaNotices = notificationsSchema.parse(await (await almaNext.notifications()).json());
  expect(almaNotices.notifications.filter((n) => n.kind.startsWith('partner-'))).toHaveLength(0);

  // Removing Agnes from the Partnerships team immediately hides her partner reminders and unread count.
  const teamsRes = await astaNext.raw('GET', '/teams');
  const teamsJson = await teamsRes.json<{ teams: { id: string; name: string }[] }>();
  const partnershipsTeam = teamsJson.teams.find((t) => t.name === 'Partnerships');
  expect(partnershipsTeam).toBeDefined();
  const removedFromTeam = await astaNext.raw(
    'DELETE',
    `/teams/${partnershipsTeam?.id}/members/${agnesNext.id}`,
  );
  expect(removedFromTeam.status).toBe(200);
  const afterTeamRemoval = notificationsSchema.parse(
    await (await agnesNext.notifications()).json(),
  );
  expect(afterTeamRemoval.notifications.filter((n) => n.kind.startsWith('partner-'))).toHaveLength(
    0,
  );
  expect(await (await agnesNext.unreadCount()).json()).toEqual({ count: 0 });
});

it('logs partner contacts newest date first, deduplicates retries, survives personal contact deletion, and blocks outsiders (NA-68 AC4)', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-11T12:00:00Z'));
  const [agnes, alma] = await Promise.all([signedIn('alpha.member3'), signedIn('alpha.member1')]);

  const created = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Nordic Genomics Example',
        ask: 'Workshop mentor network',
        ownerId: agnes.id,
        stage: 'in_conversation',
        contacts: [
          {
            name: 'Ida Example',
            role: 'Director',
            email: 'ida@example.org',
            source: 'Bio Summit',
          },
        ],
      })
    ).json(),
  );
  const partnerId = created.partner.id;
  const contactId = created.partner.contacts[0]?.id ?? '';

  // Non-partnerships member Alma gets 404.
  expect(
    (
      await alma.addContactLog(partnerId, {
        requestId: crypto.randomUUID(),
        contactDate: '2093-12-11',
        summary: 'Blocked',
      })
    ).status,
  ).toBe(404);

  // Log an earlier contact, then a newer contact, plus an idempotent retry.
  const req1 = crypto.randomUUID();
  const first = partnerDetailSchema.parse(
    await (
      await agnes.addContactLog(partnerId, {
        requestId: req1,
        contactDate: '2093-12-05',
        summary: 'Initial intro call',
      })
    ).json(),
  );
  const replay = partnerDetailSchema.parse(
    await (
      await agnes.addContactLog(partnerId, {
        requestId: req1,
        contactDate: '2093-12-05',
        summary: 'Initial intro call',
      })
    ).json(),
  );
  expect(first.partner.contactLogs).toHaveLength(1);
  expect(replay.partner.contactLogs).toHaveLength(1);

  const second = partnerDetailSchema.parse(
    await (
      await agnes.addContactLog(partnerId, {
        requestId: crypto.randomUUID(),
        contactDate: '2093-12-11',
        summary: 'Sent revised deck',
      })
    ).json(),
  );
  expect(second.partner.contactLogs.map((l) => [l.contactDate, l.summary])).toEqual([
    ['2093-12-11', 'Sent revised deck'],
    ['2093-12-05', 'Initial intro call'],
  ]);

  // Deleting the personal contact completely never breaks or leaks into contact logs.
  const deleted = partnerDetailSchema.parse(
    await (await agnes.deleteContact(partnerId, contactId)).json(),
  );
  expect(deleted.partner.contacts).toHaveLength(0);
  expect(deleted.partner.contactLogs).toHaveLength(2);
});

it('schedules future partner alarms even when expired partner_reminders rows exist or after daysPass (NA-68)', async () => {
  const start = new Date('2093-12-11T12:00:00Z');
  vi.spyOn(clock, 'now').mockReturnValue(start);
  const agnes = await signedIn('alpha.member3');
  const alpha = demoChapters.find((c) => c.slug === 'alpha');
  if (!alpha) throw new Error('Alpha demo chapter missing');
  const store = env.CHAPTER.getByName(alpha.id);

  // Clear unrelated demo schedules so storage.getAlarm() reflects partner reminders alone.
  await runInDurableObject(store, (_, { storage }) => {
    storage.sql.exec(
      "UPDATE tasks SET state = 'done', holder_id = NULL; UPDATE events SET published_at = NULL; DELETE FROM event_reminders; DELETE FROM digest_schedule;",
    );
  });

  // Create an overdue partner so a partner_reminders row exists and sets #partnerWake in the future.
  const seeded = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Expired Reminder Org Example',
        ask: 'Annual grant',
        ownerId: agnes.id,
        stage: 'contacted',
        nextStep: 'Initial follow-up',
        nextStepDate: '2093-12-09',
      })
    ).json(),
  );
  const timeZone = seeded.timeZone;

  // Age that reminder beyond the 90-day retention window directly in SQLite while #partnerWake is still in the future.
  const expiredAt = start.getTime() - 91 * 86_400_000;
  await runInDurableObject(store, (_, { storage }) => {
    storage.sql.exec(`UPDATE partner_reminders SET created_at = ${expiredAt}`);
  });

  // Creating partners whose overdue/renewal triggers fall tomorrow must still schedule tomorrow's alarm.
  const nextDayOverdue = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Due Today Org Example',
        ask: 'Speaker network',
        ownerId: agnes.id,
        stage: 'proposal',
        nextStep: 'Send speaker list',
        nextStepDate: '2093-12-11',
      })
    ).json(),
  );
  const committed = partnerDetailSchema.parse(
    await (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Future Renewal Org Example',
        ask: 'Symposium sponsor',
        ownerId: agnes.id,
        stage: 'committed',
      })
    ).json(),
  );
  expect(
    (
      await agnes.update(committed.partner.id, {
        tier: 'Gold',
        supportKind: 'money',
        supportAmountMinor: 100000,
        promises: 'Banner logo',
        renewalDate: '2094-02-10', // 61 days from 2093-12-11 -> triggers 2093-12-12
      })
    ).status,
  ).toBe(200);

  const expectedTomorrow = firstInstantOfDate('2093-12-12', timeZone).getTime();
  expect(await runInDurableObject(store, (_, { storage }) => storage.getAlarm())).toBe(
    expectedTomorrow,
  );

  // When tomorrow arrives, the alarm fires both the overdue and 60-day renewal reminders.
  const tomorrow = new Date('2093-12-12T00:05:00Z');
  vi.spyOn(clock, 'now').mockReturnValue(tomorrow);
  expect(await runDurableObjectAlarm(store)).toBe(true);
  const fired = notificationsSchema.parse(await (await agnes.notifications()).json());
  expect(
    fired.notifications.some(
      (n) => n.kind === 'partner-next-step-overdue' && n.subject.id === nextDayOverdue.partner.id,
    ),
  ).toBe(true);
  expect(
    fired.notifications.some(
      (n) => n.kind === 'partner-renewal-soon' && n.subject.id === committed.partner.id,
    ),
  ).toBe(true);

  // Passing 91 days purges expired partner_reminders and still schedules future partner alarms cleanly.
  expect((await agnes.daysPass(91)).status).toBe(204);
  const staleCount = await runInDurableObject(store, (_, { storage }) => {
    const cutoffMs = tomorrow.getTime() - 90 * 86_400_000;
    const rows = storage.sql
      .exec(`SELECT COUNT(*) AS n FROM partner_reminders WHERE created_at <= ${cutoffMs}`)
      .toArray();
    return Number(rows[0]?.n ?? 0);
  });
  expect(staleCount).toBe(0);

  // A new partner with a future next step after daysPass still gets its exact alarm scheduled.
  expect(
    (
      await agnes.create({
        requestId: crypto.randomUUID(),
        name: 'Post DaysPass Org Example',
        ask: 'Venue partner',
        ownerId: agnes.id,
        stage: 'contacted',
        nextStep: 'Confirm dates',
        nextStepDate: '2093-12-12',
      })
    ).status,
  ).toBe(200);
  const expectedAfterDaysPass = firstInstantOfDate('2093-12-13', timeZone).getTime();
  expect(await runInDurableObject(store, (_, { storage }) => storage.getAlarm())).toBe(
    expectedAfterDaysPass,
  );
});
