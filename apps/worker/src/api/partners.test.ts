import {
  importPartnersResultSchema,
  partnerDetailSchema,
  partnerStages,
  partnersListSchema,
} from '@nucleate/shared/partners';
import { runInDurableObject } from 'cloudflare:test';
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
    importRows: (body: unknown, extra?: Record<string, string>) =>
      send('POST', '/partners/import', body, extra),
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
