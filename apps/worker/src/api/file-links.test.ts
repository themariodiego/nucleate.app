import { env } from 'cloudflare:workers';
import { fileLinksSchema, type NewFileLink } from '@nucleate/shared/file-links';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const nowMoment = '2037-03-26T12:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;

const sample = (overrides: Partial<NewFileLink> = {}): NewFileLink => ({
  clientId: crypto.randomUUID(),
  url: 'https://docs.google.com/document/d/demo-notes/edit',
  title: 'Meeting notes',
  ...overrides,
});

async function signedIn(person: string) {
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
  const send = (path: string, body?: unknown, method = 'POST', extra?: Record<string, string>) =>
    ask('/api/c/alpha' + path, {
      method,
      headers: { ...headers, ...extra },
      body: body === undefined ? null : JSON.stringify(body),
    });
  const list = async (path: string, extra?: Record<string, string>) => {
    const res = await ask('/api/c/alpha' + path, { headers: { ...headers, ...extra } });
    return {
      status: res.status,
      data: res.ok ? fileLinksSchema.parse(await res.json()) : undefined,
    };
  };
  return { headers, send, list };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(clock, 'now').mockReturnValue(new Date(nowMoment));
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('attaches Google Docs, Sheets, Slides, Drive and generic links across tasks, playbooks and events with idempotency and zero outbound fetches', async () => {
  const [lead, member] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);
  const fetchSpy = vi.spyOn(globalThis, 'fetch');

  // Task: Google Doc + Google Sheet + idempotent retry + 409 conflict on changed payload.
  const doc = sample({
    url: 'https://docs.google.com/document/d/alpha-brief/edit',
    title: 'Chapter brief',
  });
  const firstPost = await member.send('/tasks/demo-alpha-task-1/links', doc);
  expect(firstPost.status).toBe(200);
  const firstData = fileLinksSchema.parse(await firstPost.json());
  expect(firstData.memberId).toBe(idOf('member1'));
  expect(firstData.links).toHaveLength(1);
  expect(firstData.links[0]).toMatchObject({
    targetKind: 'task',
    targetId: 'demo-alpha-task-1',
    url: doc.url,
    title: 'Chapter brief',
    kind: 'google_doc',
    addedBy: { id: idOf('member1'), name: 'Alma Example' },
    canEdit: true,
  });

  // Same clientId + same payload is idempotent.
  const retryPost = await member.send('/tasks/demo-alpha-task-1/links', doc);
  expect(retryPost.status).toBe(200);
  expect(fileLinksSchema.parse(await retryPost.json()).links).toHaveLength(1);

  // Same clientId + different payload returns 409 changed.
  const conflictPost = await member.send('/tasks/demo-alpha-task-1/links', {
    ...doc,
    title: 'Different title',
  });
  expect(conflictPost.status).toBe(409);
  expect(await conflictPost.json()).toEqual({ refused: 'changed' });

  // Second link on the same task: Google Sheet.
  const sheetRes = await member.send(
    '/tasks/demo-alpha-task-1/links',
    sample({
      url: 'https://docs.google.com/spreadsheets/d/alpha-budget/edit',
      title: 'Venue budget',
    }),
  );
  expect(sheetRes.status).toBe(200);
  expect(fileLinksSchema.parse(await sheetRes.json()).links.map((one) => one.kind)).toEqual([
    'google_doc',
    'google_sheet',
  ]);

  // Playbook: Google Slides + spoofed hostname stays generic link.
  const slidesRes = await member.send(
    '/playbooks/demo-alpha-meetup/links',
    sample({
      url: 'https://docs.google.com/presentation/d/alpha-deck/edit',
      title: 'Meetup slides',
    }),
  );
  expect(slidesRes.status).toBe(200);
  const spoofRes = await lead.send(
    '/playbooks/demo-alpha-meetup/links',
    sample({
      url: 'https://evil.example/docs.google.com/document/d/fake',
      title: 'Reference note',
    }),
  );
  expect(spoofRes.status).toBe(200);
  expect(fileLinksSchema.parse(await spoofRes.json()).links.map((one) => one.kind)).toEqual([
    'google_slides',
    'link',
  ]);

  // Event: Google Drive link.
  const driveRes = await member.send(
    '/events/alpha-welcome/links',
    sample({
      url: 'https://drive.google.com/drive/folders/alpha-photos',
      title: 'Event folder',
    }),
  );
  expect(driveRes.status).toBe(200);
  expect(fileLinksSchema.parse(await driveRes.json()).links[0]).toMatchObject({
    targetKind: 'event',
    targetId: 'alpha-welcome',
    kind: 'google_drive',
    title: 'Event folder',
  });

  // Never performs any outbound fetch or Google Drive API call.
  expect(fetchSpy).not.toHaveBeenCalled();
});

it('rejects unsafe URLs, control chars, empty titles and extra keys with 400', async () => {
  const member = await signedIn('alpha.member1');
  const badUrls = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'blob:https://example.com/abc',
    'file:///etc/passwd',
    'vbscript:msgbox(1)',
    'https://example.com/bad\nline',
    `https://example.com/${'x'.repeat(2050)}`,
  ];
  for (const url of badUrls) {
    const res = await member.send('/tasks/demo-alpha-task-1/links', sample({ url }));
    expect(res.status, url).toBe(400);
  }
  expect(
    (await member.send('/tasks/demo-alpha-task-1/links', sample({ title: '   ' }))).status,
  ).toBe(400);
  expect(
    (await member.send('/tasks/demo-alpha-task-1/links', { ...sample(), extra: 'nope' })).status,
  ).toBe(400);

  const ok = await member.send('/tasks/demo-alpha-task-1/links', sample());
  const linkId = fileLinksSchema.parse(await ok.json()).links[0]?.id ?? '';
  expect((await member.send(`/links/${linkId}`, { title: '   ' }, 'PATCH')).status).toBe(400);
  expect(
    (await member.send(`/links/${linkId}`, { title: 'Good', extra: true }, 'PATCH')).status,
  ).toBe(400);
});

it('enforces rename/remove permissions across adder, other member, coordinator, lead and event owner', async () => {
  const [lead, coord, member1, member2, member3] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
    signedIn('alpha.member2'),
    signedIn('alpha.member3'),
  ]);

  const created = await member1.send('/tasks/demo-alpha-task-1/links', sample());
  const linkId = fileLinksSchema.parse(await created.json()).links[0]?.id ?? '';

  // Another ordinary member sees canEdit: false and gets 403 on rename and delete.
  const seenByOther = await member2.list('/tasks/demo-alpha-task-1/links');
  expect(seenByOther.status).toBe(200);
  expect(seenByOther.data?.links[0]?.canEdit).toBe(false);
  expect((await member2.send(`/links/${linkId}`, { title: 'Hijack' }, 'PATCH')).status).toBe(403);
  expect((await member2.send(`/links/${linkId}`, undefined, 'DELETE')).status).toBe(403);

  // Adder can rename in place.
  const renamedByAdder = await member1.send(
    `/links/${linkId}`,
    { title: 'Updated notes' },
    'PATCH',
  );
  expect(renamedByAdder.status).toBe(200);
  expect(fileLinksSchema.parse(await renamedByAdder.json()).links[0]?.title).toBe('Updated notes');

  // Coordinator can rename another member's link.
  const renamedByCoord = await coord.send(`/links/${linkId}`, { title: 'Coord title' }, 'PATCH');
  expect(renamedByCoord.status).toBe(200);
  expect(fileLinksSchema.parse(await renamedByCoord.json()).links[0]?.title).toBe('Coord title');

  // Lead can remove another member's link.
  const deletedByLead = await lead.send(`/links/${linkId}`, undefined, 'DELETE');
  expect(deletedByLead.status).toBe(200);
  expect(fileLinksSchema.parse(await deletedByLead.json()).links).toEqual([]);

  // A non-lead, non-coordinator event owner (alpha.member1 owns alpha-poster) can rename and remove
  // another member's link attached to their event, while an unrelated member still gets 403.
  const onEvent = await member2.send(
    '/events/alpha-poster/links',
    sample({
      url: 'https://docs.google.com/presentation/d/poster-deck/edit',
      title: 'Poster deck',
    }),
  );
  expect(onEvent.status).toBe(200);
  const eventLinkId = fileLinksSchema.parse(await onEvent.json()).links[0]?.id ?? '';

  const seenByUnrelated = await member3.list('/events/alpha-poster/links');
  expect(seenByUnrelated.status).toBe(200);
  expect(seenByUnrelated.data?.links[0]?.canEdit).toBe(false);
  expect((await member3.send(`/links/${eventLinkId}`, { title: 'Nope' }, 'PATCH')).status).toBe(
    403,
  );
  expect((await member3.send(`/links/${eventLinkId}`, undefined, 'DELETE')).status).toBe(403);

  const seenByOwner = await member1.list('/events/alpha-poster/links');
  expect(seenByOwner.status).toBe(200);
  expect(seenByOwner.data?.links[0]?.canEdit).toBe(true);

  const renamedByOwner = await member1.send(
    `/links/${eventLinkId}`,
    { title: 'Owner renamed deck' },
    'PATCH',
  );
  expect(renamedByOwner.status).toBe(200);
  expect(fileLinksSchema.parse(await renamedByOwner.json()).links[0]?.title).toBe(
    'Owner renamed deck',
  );

  const removedByOwner = await member1.send(`/links/${eventLinkId}`, undefined, 'DELETE');
  expect(removedByOwner.status).toBe(200);
  expect(fileLinksSchema.parse(await removedByOwner.json()).links).toEqual([]);
});

it('handles concurrent attaches atomically and isolates clientId per member', async () => {
  const [member1, member2] = await Promise.all([
    signedIn('alpha.member1'),
    signedIn('alpha.member2'),
  ]);

  // Concurrent identical attaches from the same member deduplicate to a single link.
  const sameDraft = sample({
    url: 'https://docs.google.com/document/d/concurrent-notes/edit',
    title: 'Concurrent notes',
  });
  const duplicateResults = await Promise.all([
    member1.send('/tasks/demo-alpha-task-1/links', sameDraft),
    member1.send('/tasks/demo-alpha-task-1/links', sameDraft),
  ]);
  for (const res of duplicateResults) {
    expect(res.status).toBe(200);
    expect(fileLinksSchema.parse(await res.json()).links).toHaveLength(1);
  }

  // Concurrent distinct attaches from two members both persist cleanly, even when reusing a clientId
  // already used by another member.
  const sharedClientId = sameDraft.clientId;
  const distinctResults = await Promise.all([
    member2.send(
      '/tasks/demo-alpha-task-1/links',
      sample({
        clientId: sharedClientId,
        url: 'https://docs.google.com/spreadsheets/d/other-budget/edit',
        title: 'Member 2 budget',
      }),
    ),
    member1.send(
      '/tasks/demo-alpha-task-1/links',
      sample({
        url: 'https://drive.google.com/drive/folders/shared-folder',
        title: 'Shared folder',
      }),
    ),
  ]);
  for (const res of distinctResults) {
    expect(res.status).toBe(200);
  }

  const listed = await member1.list('/tasks/demo-alpha-task-1/links');
  expect(listed.status).toBe(200);
  expect(listed.data?.links.map((one) => one.title).sort()).toEqual([
    'Concurrent notes',
    'Member 2 budget',
    'Shared folder',
  ]);
});

it('returns 404 for missing or invisible targets and 412 on X-Expected-Member mismatch', async () => {
  const [lead, member1] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);

  // Missing targets return 404.
  expect((await member1.list('/tasks/no-such-task/links')).status).toBe(404);
  expect((await member1.list('/playbooks/no-such-guide/links')).status).toBe(404);
  expect((await member1.list('/events/no-such-event/links')).status).toBe(404);
  expect((await member1.send('/tasks/no-such-task/links', sample())).status).toBe(404);

  // Draft task is invisible to ordinary members (404 on GET, POST, PATCH, DELETE).
  const draftRes = await lead.send('/tasks', {
    title: 'Private lead draft',
    why: '',
    done: '',
    size: 'small',
    state: 'draft',
    teamId: null,
    due: null,
    playbookId: null,
  });
  expect(draftRes.status).toBe(201);
  const { id: draftId } = await draftRes.json<{ id: string }>();
  const leadAttached = await lead.send(`/tasks/${draftId}/links`, sample());
  expect(leadAttached.status).toBe(200);
  const draftLinkId = fileLinksSchema.parse(await leadAttached.json()).links[0]?.id ?? '';

  expect((await member1.list(`/tasks/${draftId}/links`)).status).toBe(404);
  expect((await member1.send(`/tasks/${draftId}/links`, sample())).status).toBe(404);
  expect((await member1.send(`/links/${draftLinkId}`, { title: 'Peek' }, 'PATCH')).status).toBe(
    404,
  );
  expect((await member1.send(`/links/${draftLinkId}`, undefined, 'DELETE')).status).toBe(404);

  // Unpublished event draft returns 404.
  expect((await member1.list('/events/alpha-draft/links')).status).toBe(404);
  expect((await member1.send('/events/alpha-draft/links', sample())).status).toBe(404);

  // X-Expected-Member mismatch returns 412 across all methods.
  const wrongMember = { 'X-Expected-Member': idOf('member2') };
  expect((await member1.list('/tasks/demo-alpha-task-1/links', wrongMember)).status).toBe(412);
  expect(
    (await member1.send('/tasks/demo-alpha-task-1/links', sample(), 'POST', wrongMember)).status,
  ).toBe(412);
  const realLinkRes = await member1.send('/tasks/demo-alpha-task-1/links', sample());
  const realLinkId = fileLinksSchema.parse(await realLinkRes.json()).links[0]?.id ?? '';
  expect(
    (await member1.send(`/links/${realLinkId}`, { title: 'Nope' }, 'PATCH', wrongMember)).status,
  ).toBe(412);
  expect(
    (await member1.send(`/links/${realLinkId}`, undefined, 'DELETE', wrongMember)).status,
  ).toBe(412);
});

it('keeps shared file links intact when the member who added them is removed', async () => {
  const [lead, member1] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);
  const added = await member1.send(
    '/tasks/demo-alpha-task-1/links',
    sample({
      url: 'https://docs.google.com/document/d/shared-sop/edit',
      title: 'Shared SOP',
    }),
  );
  expect(added.status).toBe(200);
  const linkId = fileLinksSchema.parse(await added.json()).links[0]?.id ?? '';

  // Remove member1 from Alpha.
  const removed = await lead.send(`/people/${idOf('member1')}`, { status: 'removed' }, 'PATCH');
  expect(removed.status).toBe(200);

  // The shared link stays on the task with addedBy cleared, and leads can still edit/remove it.
  const after = await lead.list('/tasks/demo-alpha-task-1/links');
  expect(after.status).toBe(200);
  expect(after.data?.links).toHaveLength(1);
  expect(after.data?.links[0]).toMatchObject({
    id: linkId,
    title: 'Shared SOP',
    kind: 'google_doc',
    addedBy: null,
    canEdit: true,
  });

  const renamed = await lead.send(`/links/${linkId}`, { title: 'Chapter SOP' }, 'PATCH');
  expect(renamed.status).toBe(200);
  expect(fileLinksSchema.parse(await renamed.json()).links[0]?.title).toBe('Chapter SOP');
});
