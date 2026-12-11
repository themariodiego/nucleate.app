import { ownRecordSchema, sharedRecordSchema } from '@nucleate/shared/record';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

// Growth contribution record (story 9.1): finished tasks with dates, events crewed, roles held
// (including past chapter roles), playbooks written, rewriting/hiding lines, PDF export, and
// strict per-lead sharing with zero disclosure to anyone else.

const origin = 'https://nucleate.test';
const seed = { Authorization: 'Bearer ' + env.SEED_TOKEN };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [astaId, akselId, almaId, antonId] = [
  idOf('lead'),
  idOf('coordinator'),
  idOf('member1'),
  idOf('member2'),
];

async function signedIn(person: string, slug = 'alpha') {
  const door = await ask('/api/demo/session/' + person, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const headers = {
    Origin: origin,
    Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    'Content-Type': 'application/json',
  };
  const get = (path: string, extra?: Record<string, string>) =>
    ask(`/api/c/${slug}${path}`, { headers: { ...headers, ...extra } });
  const send = (path: string, body: unknown = {}, method = 'PUT', extra?: Record<string, string>) =>
    ask(`/api/c/${slug}${path}`, {
      method,
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
    });
  return {
    headers,
    get,
    send,
    read: async () => ownRecordSchema.parse(await (await get('/record')).json()),
    editEntry: (body: unknown) => send('/record/entry', body, 'PUT'),
    shareWith: (leadId: string, shared: boolean) =>
      send(`/record/shares/${leadId}`, { shared }, 'PUT'),
    readShared: (targetId: string) => get(`/record/members/${targetId}`),
    pdf: (extra?: Record<string, string>) => get('/record/pdf', extra),
  };
}

beforeEach(async () => {
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('collects finished tasks, crewed events, current and past roles, and playbooks written for the member', async () => {
  const [asta, aksel] = [await signedIn('alpha.lead'), await signedIn('alpha.coordinator')];

  // 1. Aksel finishes a task published by Asta.
  const created = await asta.send(
    '/tasks',
    {
      title: 'Confirm keynote speaker',
      why: 'Opens the autumn symposium.',
      done: 'Speaker confirmed in writing.',
      size: 'medium',
      state: 'open',
      teamId: null,
      due: null,
      playbookId: null,
    },
    'POST',
  );
  expect(created.status).toBe(201);
  const { id: taskId } = await created.json<{ id: string }>();
  expect((await aksel.send(`/tasks/${taskId}/claim`, {}, 'POST')).status).toBe(200);
  expect(
    (
      await aksel.send(
        `/tasks/${taskId}/submit`,
        { note: 'Confirmed.', links: ['https://example.com/keynote'] },
        'POST',
      )
    ).status,
  ).toBe(200);
  expect((await asta.send(`/tasks/${taskId}/approve`, {}, 'POST')).status).toBe(200);

  // 2. Aksel claims a crew role on a published Alpha event.
  const roleId = crypto.randomUUID();
  expect(
    (
      await asta.send(
        '/events/alpha-welcome/crew',
        { expectedMember: astaId, kind: 'role', id: roleId, name: 'AV desk' },
        'PUT',
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await aksel.send(
        '/events/alpha-welcome/crew',
        { expectedMember: akselId, kind: 'claim', id: roleId },
        'PUT',
      )
    ).status,
  ).toBe(200);

  // 3. Aksel writes a playbook, then Asta revises it to v2 — v1 authorship still credits Aksel.
  const guideId = crypto.randomUUID();
  expect(
    (
      await aksel.send(
        '/playbooks',
        {
          id: guideId,
          content: {
            title: 'Run a lab tour',
            category: 'Events',
            purpose: 'Prepare hosts and guests.',
            body: '## Checklist\nSend arrival directions.',
          },
        },
        'POST',
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await asta.send(
        `/playbooks/${guideId}`,
        {
          base: 1,
          content: {
            title: 'Run a lab tour (updated)',
            category: 'Events',
            purpose: 'Prepare hosts and guests.',
            body: '## Checklist\nSend arrival directions and badges.',
          },
        },
        'PUT',
      )
    ).status,
  ).toBe(200);

  // 4. Asta promotes Aksel to lead — both Lead and past Coordinator roles appear in Roles held.
  expect((await asta.send(`/people/${akselId}`, { role: 'lead' }, 'PATCH')).status).toBe(200);

  const rec = await aksel.read();
  expect(rec.entries).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        key: `task:${taskId}`,
        kind: 'task',
        text: 'Confirm keynote speaker',
      }),
      expect.objectContaining({
        key: 'event:alpha-welcome',
        kind: 'event',
        text: 'Winter welcome evening — AV desk',
      }),
      expect.objectContaining({ key: 'role:chapter:lead', kind: 'role', text: 'Lead, Alpha' }),
      expect.objectContaining({
        key: 'role:chapter:coordinator',
        kind: 'role',
        text: 'Coordinator, Alpha',
      }),
      expect.objectContaining({
        key: 'role:team-coordinator:demo-alpha-team-1',
        kind: 'role',
        text: 'Team coordinator, Events',
      }),
      expect.objectContaining({
        key: `playbook:${guideId}`,
        kind: 'playbook',
        text: 'Run a lab tour (updated)',
      }),
      // Seeded demo playbook owned by Aksel also appears, while the unowned starter playbook does not.
      expect.objectContaining({
        key: 'playbook:demo-alpha-meetup',
        kind: 'playbook',
        text: 'Prepare a meetup room',
      }),
    ]),
  );
  expect(rec.entries.some((entry) => entry.key === 'playbook:demo-playbook-1')).toBe(false);
});

it('lets a member rewrite, reset, hide and show their own lines, rejects invalid edits and exports PDF', async () => {
  const anton = await signedIn('alpha.member2');
  const before = await anton.read();
  const taskEntry = before.entries.find((entry) => entry.key === 'task:demo-alpha-finished');
  expect(taskEntry?.text).toBe('Finish the welcome guide');

  // Rewrite line.
  const rewritten = await anton.editEntry({
    key: 'task:demo-alpha-finished',
    text: 'Authored onboarding welcome guide for 30+ new volunteers',
  });
  expect(rewritten.status).toBe(200);
  const afterEdit = ownRecordSchema.parse(await rewritten.json());
  expect(afterEdit.entries.find((entry) => entry.key === 'task:demo-alpha-finished')).toMatchObject(
    {
      original: 'Finish the welcome guide',
      custom: 'Authored onboarding welcome guide for 30+ new volunteers',
      text: 'Authored onboarding welcome guide for 30+ new volunteers',
      hidden: false,
    },
  );

  // Hide role line.
  const hidden = await anton.editEntry({ key: 'role:chapter:member', hidden: true });
  expect(hidden.status).toBe(200);

  // PDF includes rewritten line and omits hidden line.
  const pdfRes = await anton.pdf();
  expect(pdfRes.status).toBe(200);
  expect(pdfRes.headers.get('Content-Type')).toBe('application/pdf');
  expect(pdfRes.headers.get('Content-Disposition')).toMatch(
    /^attachment; filename="anton-example-alpha-record\.pdf"$/,
  );
  const pdfText = new TextDecoder('latin1').decode(await pdfRes.arrayBuffer());
  expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
  expect(pdfText).toContain('Authored onboarding welcome guide for 30+ new volunteers');
  expect(pdfText).not.toContain('Member, Alpha');

  // Reset rewritten line back to original.
  const reset = await anton.editEntry({ key: 'task:demo-alpha-finished', text: null });
  expect(reset.status).toBe(200);
  const afterReset = ownRecordSchema.parse(await reset.json());
  expect(
    afterReset.entries.find((entry) => entry.key === 'task:demo-alpha-finished'),
  ).toMatchObject({
    custom: null,
    text: 'Finish the welcome guide',
  });

  // Hiding every remaining visible line makes PDF export return 409 empty.
  for (const entry of afterReset.entries) {
    if (!entry.hidden) {
      expect((await anton.editEntry({ key: entry.key, hidden: true })).status).toBe(200);
    }
  }
  const emptyPdf = await anton.pdf();
  expect(emptyPdf.status).toBe(409);
  expect(await emptyPdf.json()).toEqual({ refused: 'empty' });

  // Invalid bodies return 400; keys not in this member's record return 404.
  expect((await anton.editEntry({ key: 'task:demo-alpha-finished', text: '   ' })).status).toBe(
    400,
  );
  expect((await anton.editEntry({ key: 'task:demo-alpha-finished' })).status).toBe(400);
  expect((await anton.editEntry({ key: 'task:not-mine', hidden: true })).status).toBe(404);
});

it('keeps records private unless shared with a specific lead, and revokes access on unshare or demotion', async () => {
  const [asta, aksel, alma, anton] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
    signedIn('alpha.member2'),
  ]);

  // Anton rewrites his finished task and hides his team role.
  expect(
    (
      await anton.editEntry({
        key: 'task:demo-alpha-finished',
        text: 'Led chapter welcome guide launch',
      })
    ).status,
  ).toBe(200);
  expect((await anton.editEntry({ key: 'role:team:demo-alpha-team-1', hidden: true })).status).toBe(
    200,
  );

  // Nobody else can read Anton's record before sharing — not a lead, not a coordinator, not a member.
  for (const reader of [asta, aksel, alma]) {
    expect((await reader.readShared(antonId)).status).toBe(404);
  }

  // Anton cannot share with a non-lead, himself, or an unknown id.
  expect((await anton.shareWith(akselId, true)).status).toBe(404);
  expect((await anton.shareWith(antonId, true)).status).toBe(404);
  expect((await anton.shareWith('member-does-not-exist', true)).status).toBe(404);

  // Promote Aksel to a second lead so we can verify per-lead sharing AND demotion cleanup.
  expect((await asta.send(`/people/${akselId}`, { role: 'lead' }, 'PATCH')).status).toBe(200);

  // Anton shares with Aksel only (not Asta).
  expect((await anton.shareWith(akselId, true)).status).toBe(200);
  // Idempotent repeat share succeeds.
  expect((await anton.shareWith(akselId, true)).status).toBe(200);

  // Asta (unshared lead) and Alma (member) still get 404.
  expect((await asta.readShared(antonId)).status).toBe(404);
  expect((await alma.readShared(antonId)).status).toBe(404);

  // Aksel (shared lead) sees Anton's visible record with rewritten text, no hidden lines, no original text.
  const akselHome = await aksel.read();
  expect(akselHome.sharedWithMe.map((m) => m.id)).toEqual([antonId]);
  const sharedRes = await aksel.readShared(antonId);
  expect(sharedRes.status).toBe(200);
  const shared = sharedRecordSchema.parse(await sharedRes.json());
  expect(shared.owner.id).toBe(antonId);
  expect(shared.entries.map((e) => e.text)).toContain('Led chapter welcome guide launch');
  expect(shared.entries.some((e) => e.key === 'role:team:demo-alpha-team-1')).toBe(false);
  expect(JSON.stringify(shared)).not.toContain('Finish the welcome guide');

  // Demoting Aksel revokes access immediately AND deletes the share so re-promotion does not restore it.
  expect((await asta.send(`/people/${akselId}`, { role: 'coordinator' }, 'PATCH')).status).toBe(
    200,
  );
  expect((await aksel.readShared(antonId)).status).toBe(404);
  expect((await aksel.read()).sharedWithMe).toEqual([]);
  expect((await asta.send(`/people/${akselId}`, { role: 'lead' }, 'PATCH')).status).toBe(200);
  expect((await aksel.readShared(antonId)).status).toBe(404);

  // Sharing with Asta and then stopping sharing revokes access cleanly.
  expect((await anton.shareWith(astaId, true)).status).toBe(200);
  expect((await asta.readShared(antonId)).status).toBe(200);
  expect((await anton.shareWith(astaId, false)).status).toBe(200);
  expect((await asta.readShared(antonId)).status).toBe(404);
});

it('enforces X-Expected-Member binding (412) and cross-chapter isolation (404)', async () => {
  const [asta, betaLead] = [await signedIn('alpha.lead'), await signedIn('beta.lead', 'beta')];
  const wrongMember = { 'X-Expected-Member': almaId };
  expect((await asta.get('/record', wrongMember)).status).toBe(412);
  expect(
    (
      await asta.send(
        '/record/entry',
        { key: 'role:chapter:lead', hidden: true },
        'PUT',
        wrongMember,
      )
    ).status,
  ).toBe(412);
  expect(
    (await asta.send(`/record/shares/${almaId}`, { shared: false }, 'PUT', wrongMember)).status,
  ).toBe(412);
  expect((await asta.pdf(wrongMember)).status).toBe(412);
  expect((await asta.get(`/record/members/${antonId}`, wrongMember)).status).toBe(412);

  // Beta's lead cannot read Alpha's record routes at all.
  const crossChapter = await ask(`/api/c/alpha/record/members/${antonId}`, {
    headers: betaLead.headers,
  });
  expect(crossChapter.status).toBe(404);
  // Keep clock import exercised for deterministic checks if extended.
  expect(clock.now()).toBeInstanceOf(Date);
});
