import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { startingSettings } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { ChapterStore } from './chapter-store';
import { askerHeader } from './doors';

// Storage is shared by the tests of one file, so every test makes a chapter of its own.
const newChapter = () => env.CHAPTER.getByName(crypto.randomUUID());

const now = new Date('2026-11-19T12:00:00Z');
const lead = { userId: 'user-lead', email: 'gamma.lead@nucleate.test', invitationId: null };
/** What a chapter is started with beside what every chapter is: its name, and its home country's currency. */
const gamma = { name: 'Gamma', currency: 'DKK' };
const member = (name: string) => ({
  id: crypto.randomUUID(),
  userId: crypto.randomUUID(),
  name,
  role: 'member' as const,
  createdAt: now,
});

/** Who the store holds as members, read from its own table: whom, and in which role. */
const membersOf = (chapter: DurableObjectStub<ChapterStore>) =>
  runInDurableObject(chapter, (_: ChapterStore, { storage }) =>
    storage.sql.exec('SELECT user_id, role FROM members ORDER BY created_at').toArray(),
  );

function wake(chapter: DurableObjectStub<ChapterStore>) {
  return runInDurableObject(chapter, (instance: ChapterStore, state) => ({
    instance,
    schema: state.storage.sql.exec('SELECT name, sql FROM sqlite_schema ORDER BY name').toArray(),
    applied: state.storage.sql.exec('SELECT created_at FROM __drizzle_migrations').toArray(),
  }));
}

it('migrates when it wakes, and a second wake changes nothing', async () => {
  const chapter = newChapter();
  await chapter.loadDemo([member('Asta Example')], now);
  const first = await wake(chapter);
  expect(first.schema.map((entry) => entry.name)).toContain('members');
  // One migration per story that changed the schema: story 3.3 has two, the ninth and the tenth,
  // story 3.4 the eleventh, story 3.5 the twelfth, story 3.6 the thirteenth, story 3.7 the
  // fourteenth, story 3.8 the fifteenth, story 4.1 the sixteenth, story 4.2 the seventeenth,
  // and story 4.4 adds reads, mail schedules, preference generations and delivery backoff.
  // Epic 5 adds guide metadata, version history, attribution, onboarding progress and checklist configuration.
  // Epic 6 adds scheduled events, proposals and review comments, registration, reminders and event crew.
  expect(first.schema.map((entry) => entry.name)).toEqual(
    expect.arrayContaining([
      'proposals',
      'proposal_comments',
      'event_reminders',
      'event_roles',
      'event_budget_lines',
      'event_tasks',
      'event_wraps',
      'event_attendance',
      'focus_sessions',
      'weekly_goals',
      'rank_choices',
      'seasons',
      'perks',
      'perk_requests',
      'record_entries',
      'record_shares',
      'member_role_history',
      'goals',
      'goal_tasks',
      'one_on_ones',
      'one_on_one_action_items',
      'opportunities',
      'opportunity_saves',
      'feedback',
      'partners',
      'partner_contacts',
      'partner_contact_logs',
      'partner_reminders',
      'partner_requests',
      'feedback_notifications',
      'slack_config',
      'slack_posts',
      'file_links',
      'import_requests',
      'release_note_opt_ins',
      'release_note_sends',
    ]),
  );
  // Migration 0038 identifies each unfinished membership by its own redemption.
  // Epic 7 adds focus sessions (0039), what a recorded one ends with (0040), and a member's
  // choice to be shown among who is working now (0041), and their weekly goal (0042). Story 8.1
  // adds who made a correction of XP (0043), story 8.2 a member's choice about Rank (0044),
  // story 8.4 Rank's seasons (0045), story 8.5 perks and the requests for them (0046),
  // story 9.1 Growth record edits, shares and chapter role history (0047),
  // story 9.2 season goals and task links (0048),
  // story 9.3 1:1s and their action items (0049),
  // story 9.4 opportunities and private saves (0050),
  // story 10.1 app feedback (0051),
  // story 10.4 partners pipeline, contacts and idempotency keys (0052),
  // story 10.2 feedback status notifications (0053),
  // story 10.5 partner promises, contact logs and reminders (0054),
  // story 11.4 Slack webhook config and outbox posts (0055),
  // story 11.6 attached file links on tasks, playbooks and events (0056),
  // story 11.5 chapter data imports and imported event attendance/signups (0057),
  // story 11.2 through-Claude task attribution on task_events, comments, and submissions (0058),
  // story 12.3 release notes opt-ins and chapter send history (0059),
  // and security hardening for durable maintainer feedback delivery and per-member goal client IDs (0060).
  expect(first.applied).toHaveLength(61);

  await evictDurableObject(chapter);
  const second = await wake(chapter);

  expect(second.instance).not.toBe(first.instance);
  expect(second.schema).toEqual(first.schema);
  expect(second.applied).toEqual(first.applied);
  expect(await chapter.listMembers()).toMatchObject([{ name: 'Asta Example' }]);
});

it.each(['Alma Example', 'Birk Sample'])(
  'starts each test in an empty chapter: %s',
  async (name) => {
    const chapter = newChapter();
    expect(await chapter.listMembers()).toEqual([]);

    await chapter.loadDemo([member(name)], now);

    expect(await chapter.listMembers()).toMatchObject([{ name }]);
  },
);

it('starts a chapter once: a welcome playbook, an onboarding checklist, three example tasks, and its first lead invited', async () => {
  const chapter = newChapter();
  expect(await chapter.start(lead.email, gamma, now)).toEqual(expect.any(String));
  expect(await chapter.start('another@nucleate.test', gamma, now)).toBeUndefined();

  // Nobody reads it before the lead has joined, and nobody joins who was not invited.
  expect(await chapter.contentsFor(lead.userId)).toBeUndefined();
  expect(
    await chapter.join({ ...lead, userId: 'user-other', email: 'other@nucleate.test' }, now),
  ).toBe(false);
  expect([await chapter.join(lead, now), await chapter.join(lead, now)]).toEqual([true, true]);
  // An invitation works once: the same email does not bring a second person in.
  expect(await chapter.join({ ...lead, userId: 'user-twin' }, now)).toBe(false);

  expect(await membersOf(chapter)).toEqual([{ user_id: lead.userId, role: 'lead' }]);
  // The roster of people is the demo data's alone: a chapter that somebody started lists nobody.
  expect(await chapter.listMembers()).toEqual([]);
  // No name until she says it, on her first sign-in: to her own eyes she goes by her email.
  expect(await chapter.profileOf(lead.userId)).toMatchObject({ name: '', email: lead.email });
  expect(await chapter.memberOf(lead.userId)).toEqual({ name: lead.email, role: 'lead' });
  const contents = await chapter.contentsFor(lead.userId);
  expect(contents?.playbooks).toEqual([{ title: 'Welcome to your chapter workspace' }]);
  expect(contents?.onboardingSteps.map(({ title }) => title)).toEqual([
    'Complete your profile',
    'Read the welcome playbook',
    'Join a team',
    'Claim a first task',
    'Connect Claude',
  ]);
  expect(contents?.tasks.map(({ example }) => example)).toEqual([true, true, true]);
  // Each of the three is on the board from the start, written as a clear task is (story 3.1).
  const board = await chapter.tasksFor(lead.userId);
  expect(board?.tasks.map(({ state, done }) => [state, done.length > 20])).toEqual(
    Array.from({ length: 3 }, () => ['open', true]),
  );
  expect(await chapter.contentsFor('user-other')).toBeUndefined();
  expect(await chapter.tasksFor('user-other')).toBeUndefined();
});

/**
 * What the store tells a chapter's lead: the settings with their history, under the name the
 * directory has for the chapter, and the currency a proposer is asked for an estimate in.
 */
async function toldTo(chapter: DurableObjectStub<ChapterStore>, startedAs: string) {
  const [kept, asked] = [
    await chapter.settingsFor(lead.userId, startedAs),
    await chapter.proposalsFor(lead.userId),
  ];
  if (typeof kept !== 'object' || typeof asked !== 'object') throw new Error('Expected a lead.');
  const { settings, timeZoneSaved, history, older } = kept;
  return { settings, timeZoneSaved, history, older, asked: asked.currency, id: asked.memberId };
}

it('starts a chapter in the currency of its home country, before any lead has set anything', async () => {
  const chapter = newChapter();
  await chapter.start(lead.email, { name: 'Gamma', currency: 'SEK' }, now);
  await chapter.join(lead, now);

  // Its settings are its own from the start, under the name it was started by: what the directory
  // calls it is asked for no more. The limit for a second lead's approval is unset, as in every
  // chapter (answer A50); nothing is in the history, and no lead has saved a time zone.
  expect(await toldTo(chapter, 'Another name')).toMatchObject({
    settings: { ...startingSettings, name: 'Gamma', currency: 'SEK', budgetLimitMinor: null },
    timeZoneSaved: false,
    history: [],
    older: false,
    // Whoever proposes an event is asked for an estimate in it.
    asked: 'SEK',
  });
});

it('keeps the currency of a chapter that was started before a chapter said its home country', async () => {
  const chapter = newChapter();
  await chapter.start(lead.email, { name: 'Gamma', currency: 'SEK' }, now);
  await chapter.join(lead, now);
  // Such a chapter was started with no settings of its own, and no migration writes any for it.
  await runInDurableObject(chapter, (_: ChapterStore, { storage }) => {
    storage.sql.exec('DELETE FROM settings');
  });
  await evictDurableObject(chapter);

  const before = await toldTo(chapter, 'Gamma');
  expect(before.settings).toEqual({ ...startingSettings, name: 'Gamma' });
  expect([before.settings.currency, before.asked]).toEqual(['DKK', 'DKK']);
  // And the currency a lead chose there is the one it keeps: nothing is read from a country again.
  const euro = { currency: 'EUR', expectedBudgetCurrency: 'DKK' };
  await chapter.changeSettings(lead.userId, euro, 'Gamma', now, before.id);
  await evictDurableObject(chapter);
  expect(await toldTo(chapter, 'Gamma')).toMatchObject({
    settings: { currency: 'EUR' },
    asked: 'EUR',
  });
});

/** How many rows a chapter's store holds, in every table of the app's own. */
const rowsIn = (chapter: DurableObjectStub<ChapterStore>) =>
  runInDurableObject(chapter, (_: ChapterStore, { storage: { sql } }) => {
    const ours = `SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'`;
    const count = ({ name }: { name: string }) =>
      sql.exec(`SELECT * FROM ${name}`).toArray().length;
    return sql.exec<{ name: string }>(ours).toArray().map(count);
  });

it('takes a chapter back only for the start that made it, and only while nobody has joined', async () => {
  const [unjoined, joined] = [newChapter(), newChapter()];
  const [started, other] = [
    await unjoined.start(lead.email, gamma, now),
    await joined.start(lead.email, gamma, now),
  ];
  await joined.join(lead, now);
  const before = [await rowsIn(unjoined), await rowsIn(joined)];

  // Somebody else's start, a made-up one and none at all take nothing back: the chapter waits for its lead.
  for (const start of [other ?? '', crypto.randomUUID(), '']) {
    expect(await unjoined.abandon(start), start).toBe(false);
  }
  expect(await joined.abandon(other ?? '')).toBe(false);
  expect([await rowsIn(unjoined), await rowsIn(joined)]).toEqual(before);

  expect(await unjoined.abandon(started ?? '')).toBe(true);
  expect(await rowsIn(unjoined)).toEqual(Array.from({ length: 64 }, () => 0));
  expect(await unjoined.join(lead, now)).toBe(false);
});

it('lets a lead alone invite, see who is invited and cancel, and invites nobody when one of a list is refused', async () => {
  const chapter = newChapter();
  await chapter.start(lead.email, gamma, now);
  await chapter.join(lead, now);
  const [carl, mia, nora] = ['carl', 'mia', 'nora'].map((first) => `${first}@nucleate.test`);
  // `userId` is who the directory knows an address as: nobody, unless a test says otherwise.
  const as = (role: 'lead' | 'coordinator' | 'member', email = '', userId?: string) => ({
    email,
    role,
    userId,
  });

  // Two addresses the directory does not know: nobody's, so nobody's here either.
  const first = await chapter.invite(
    lead.userId,
    [as('coordinator', carl), as('member', mia)],
    now,
  );
  expect(first).toMatchObject({
    invited: [
      { email: carl, role: 'coordinator' },
      { email: mia, role: 'member' },
    ],
  });
  await chapter.join({ ...lead, userId: 'user-carl', email: carl ?? '' }, now);
  await chapter.join({ ...lead, userId: 'user-mia', email: mia ?? '' }, now);
  expect([await chapter.memberOf('user-carl'), await chapter.memberOf('user-mia')]).toEqual([
    { name: carl, role: 'coordinator' },
    { name: mia, role: 'member' },
  ]);
  expect(await chapter.invite(lead.userId, [as('lead', nora)], now)).toHaveProperty('invited');
  const waiting = await chapter.invitationsFor(lead.userId);
  if (!Array.isArray(waiting)) throw new Error('The verified lead needs an invitation list');
  expect(waiting).toMatchObject([{ id: expect.any(String) as string, email: nora, role: 'lead' }]);

  // A coordinator, a member and somebody who is not in the chapter get nothing and change nothing.
  for (const actor of ['user-carl', 'user-mia', 'user-nobody']) {
    expect([
      await chapter.invite(actor, [as('lead', 'friend@nucleate.test')], now),
      await chapter.invitationsFor(actor),
      await chapter.cancelInvitations(actor, [waiting[0]?.id ?? ''], now),
    ]).toEqual([undefined, undefined, undefined]);
  }
  // Each address that cannot be invited is named, in the order asked, and the one that could is not.
  const barred = [{ email: 'barred@nucleate.test', reason: 'address' as const }];
  const asked = [as('member', carl, 'user-carl'), as('member', nora), as('lead', barred[0]?.email)];
  expect(
    await chapter.invite(lead.userId, [...asked, as('member', 'new@nucleate.test')], now, barred),
  ).toEqual({
    refused: [{ email: carl, reason: 'member' }, { email: nora, reason: 'invited' }, ...barred],
  });
  // An address twice in one list is refused like one invited already, and its first is not written.
  const twice = [as('member', 'twin@nucleate.test'), as('lead', 'twin@nucleate.test')];
  expect(await chapter.invite(lead.userId, twice, now)).toEqual({
    refused: [{ email: 'twin@nucleate.test', reason: 'invited' }],
  });
  expect(await chapter.invitationsFor(lead.userId)).toEqual(waiting);

  // A cancelled invitation makes nobody a member, and is cancelled once.
  const ids = ['no-such-invitation', waiting[0]?.id ?? ''];
  expect(await chapter.cancelInvitations(lead.userId, ids, now)).toEqual(ids.slice(1));
  expect(await chapter.cancelInvitations(lead.userId, ids, now)).toEqual([]);
  expect(await chapter.join({ ...lead, userId: 'user-nora', email: nora ?? '' }, now)).toBe(false);
  expect(await chapter.invitationsFor(lead.userId)).toEqual([]);
});

it('lists who is invited newest first, and those invited at one time by their address', async () => {
  const chapter = newChapter();
  await chapter.start(lead.email, gamma, now);
  await chapter.join(lead, now);
  const invite = (at: Date, ...first: string[]) =>
    chapter.invite(
      lead.userId,
      first.map((name) => ({
        email: `${name}@nucleate.test`,
        role: 'member' as const,
        userId: undefined,
      })),
      at,
    );
  await invite(new Date(now.getTime() + 60_000), 'nora', 'carl');
  await invite(now, 'mads', 'anna');
  await invite(new Date(now.getTime() + 120_000), 'ida');

  const listed = await chapter.invitationsFor(lead.userId);
  if (!Array.isArray(listed)) throw new Error('The verified lead needs an invitation list');
  expect(listed.map(({ email }) => email.split('@')[0])).toEqual([
    ...['ida', 'carl', 'nora'],
    ...['anna', 'mads'],
  ]);
});

it('lets nobody in by an invitation that was cancelled, also once its address is invited again', async () => {
  const chapter = newChapter();
  await chapter.start(lead.email, gamma, now);
  await chapter.join(lead, now);
  const nora = { userId: 'user-nora', email: 'nora@nucleate.test' };
  const invitedAs = async (role: 'lead' | 'member') => {
    const asked = [{ email: nora.email, role, userId: undefined }];
    const answer = await chapter.invite(lead.userId, asked, now);
    return answer && 'invited' in answer ? (answer.invited[0]?.id ?? '') : '';
  };
  const cancelled = await invitedAs('lead');
  await chapter.cancelInvitations(lead.userId, [cancelled], now);
  const sentAfter = await invitedAs('member');

  // The directory may still hold the cancelled invitation's link: the store is what decides.
  expect(await chapter.join({ ...nora, invitationId: cancelled }, now)).toBe(false);
  const another = { userId: 'user-mads', email: 'mads@nucleate.test', invitationId: sentAfter };
  expect(await chapter.join(another, now)).toBe(false);
  expect(await chapter.memberOf(nora.userId)).toBeUndefined();

  expect(await chapter.join({ ...nora, invitationId: sentAfter }, now)).toBe(true);
  expect(await chapter.memberOf(nora.userId)).toEqual({ name: nora.email, role: 'member' });
});

it('has no way to swap a chapter’s people but the demo data’s, which never empties a chapter somebody started', async () => {
  expect(Object.getOwnPropertyNames(ChapterStore.prototype)).not.toContain('replaceMembers');
  const [waiting, joined, demo] = [newChapter(), newChapter(), newChapter()];
  for (const chapter of [waiting, joined]) await chapter.start(lead.email, gamma, now);
  await joined.join(lead, now);
  const asta = member('Asta Example');

  for (const ENVIRONMENT of ['production', '', undefined]) {
    const elsewhere = { ...env, ENVIRONMENT } as Env;
    const swapped = runInDurableObject(demo, (_: ChapterStore, state) =>
      new ChapterStore(state, elsewhere).loadDemo([asta], now),
    );
    await expect(swapped, String(ENVIRONMENT)).rejects.toThrow('local app and the preview');
  }
  // A chapter that waits for its lead, and one whose lead has joined, are not the demo data's.
  const before = [await rowsIn(waiting), await rowsIn(joined)];
  expect([await waiting.loadDemo([asta], now), await joined.loadDemo([asta], now)]).toEqual([
    false,
    false,
  ]);
  expect([await rowsIn(waiting), await rowsIn(joined)]).toEqual(before);

  // A demo store is loaded again and again, also once a lead there has invited somebody and
  // somebody has joined. It is known by either mark alone: a demo person in it (the playbook was
  // deleted), or the demo playbook (it was loaded without people).
  const [byItsPlaybook, sql] = [newChapter(), `DELETE FROM playbooks`];
  expect([await demo.loadDemo([asta], now), await byItsPlaybook.loadDemo([], now)]).toEqual([
    true,
    true,
  ]);
  for (const [chapter, lost] of [
    [demo, sql],
    [byItsPlaybook, ''],
  ] as const) {
    await runInDurableObject(chapter, (_: ChapterStore, { storage }) => {
      storage.sql.exec(
        `INSERT INTO invitations VALUES ('i', 'invited@nucleate.test', 'member', 0)`,
      );
      storage.sql.exec(
        `INSERT INTO members (id, user_id, name, role, created_at) VALUES ('m', 'user-new', 'New Example', 'member', 0); ${lost}`,
      );
    });
    expect(await chapter.loadDemo([asta], now)).toBe(true);
    expect(await chapter.listMembers()).toMatchObject([{ name: 'Asta Example' }]);
    expect(
      await chapter.join({ ...lead, userId: 'user-x', email: 'invited@nucleate.test' }, now),
    ).toBe(false);
  }
});

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 7]).buffer;
const leading = (name: string) => ({ ...member(name), role: 'lead' as const });

it('removes a member’s photo with the member: the store enforces its foreign keys', async () => {
  const chapter = newChapter();
  const alma = member('Alma Example');
  await chapter.loadDemo([alma], now);
  expect(await chapter.keepPhoto(alma.userId, jpeg, now)).toEqual(expect.any(String));
  const photosLeft = await runInDurableObject(chapter, (_: ChapterStore, state) => {
    state.storage.sql.exec('DELETE FROM members WHERE id = ?', alma.id);
    return state.storage.sql.exec('SELECT count(*) AS n FROM photos').one().n;
  });
  expect(photosLeft).toBe(0);
});

it('keeps a removed member’s name for what they did, forgets the rest, and lets them be invited back', async () => {
  const chapter = newChapter();
  const [asta, anton] = [leading('Asta Example'), member('Anton Example')];
  await chapter.loadDemo([asta, { ...anton, email: 'anton@nucleate.test' }], now);
  const said = {
    name: 'Anton Example',
    line: 'Events.',
    work: 'Physics',
    skills: ['Design'],
    wants: [],
  };
  await chapter.saveProfile(
    anton.userId,
    { ...said, timeZone: 'Europe/Copenhagen', showEmail: true },
    now,
  );
  await chapter.keepPhoto(anton.userId, jpeg, now);

  const removed = await chapter.changeMember(asta.userId, anton.id, { status: 'removed' }, now);
  expect(removed).toMatchObject({ userId: anton.userId, person: { status: 'removed' } });
  expect(await chapter.memberOf(anton.userId)).toBeUndefined();
  expect(await chapter.personFor(asta.userId, anton.id)).toEqual({
    id: anton.id,
    name: 'Anton Example',
    role: 'member',
    status: 'removed',
    photo: null,
    line: '',
    work: '',
    skills: [],
    wants: [],
  });
  // The row itself: his name and who he is to the directory, and nothing else he gave.
  const [row, photos] = await runInDurableObject(chapter, (_: ChapterStore, state) => [
    state.storage.sql.exec('SELECT * FROM members WHERE id = ?', anton.id).one(),
    state.storage.sql.exec('SELECT count(*) AS n FROM photos').one().n,
  ]);
  expect(row).toMatchObject({
    user_id: anton.userId,
    name: 'Anton Example',
    status: 'removed',
    email: null,
    line: '',
    work: '',
    skills: '[]',
    wants: '[]',
    time_zone: null,
    show_email: 0,
  });
  expect(photos).toBe(0);

  // Invited again, he comes back under the same row, in the role of the new invitation.
  const email = 'anton@nucleate.test';
  expect(
    await chapter.invite(asta.userId, [{ email, role: 'coordinator', userId: anton.userId }], now),
  ).toMatchObject({ invited: [{ email }] });
  expect(await chapter.join({ userId: anton.userId, email, invitationId: null }, now)).toBe(true);
  expect(await chapter.personFor(asta.userId, anton.id)).toMatchObject({
    name: 'Anton Example',
    role: 'coordinator',
    status: 'active',
  });
});

it.each(['paused', 'removed'] as const)(
  'answers a %s member as nobody, from the store alone, whatever the directory still says',
  async (status) => {
    const chapter = newChapter();
    const [asta, aksel, anton] = [
      leading('Asta Example'),
      leading('Aksel Example'),
      member('Anton Example'),
    ];
    await chapter.loadDemo([asta, aksel, anton], now);
    const photo = await chapter.keepPhoto(anton.userId, jpeg, now);
    const contents = await chapter.contentsFor(anton.userId);
    expect(contents).toBeDefined();

    for (const who of [anton, aksel]) {
      expect(await chapter.changeMember(asta.userId, who.id, { status }, now)).toMatchObject({
        person: { status },
      });
    }
    // Their rows are there, in the store: only where they stand has changed.
    const rows = await runInDurableObject(chapter, (_: ChapterStore, state) =>
      state.storage.sql.exec('SELECT name, status FROM members ORDER BY name').toArray(),
    );
    expect(rows).toEqual([
      { name: 'Aksel Example', status },
      { name: 'Anton Example', status },
      { name: 'Asta Example', status: 'active' },
    ]);

    const said = {
      name: 'Anton B. Example',
      line: '',
      work: '',
      skills: [],
      wants: [],
      timeZone: null,
      showEmail: false,
    };
    expect([
      await chapter.memberOf(anton.userId),
      await chapter.profileOf(anton.userId),
      await chapter.saveProfile(anton.userId, said, now),
      await chapter.keepPhoto(anton.userId, jpeg, now),
      await chapter.personFor(anton.userId, asta.id),
      await chapter.peopleFor(anton.userId),
      await chapter.photoFor(anton.userId, photo ?? ''),
      await chapter.contentsFor(anton.userId),
      await chapter.playbooksFor(anton.userId),
    ]).toEqual(Array.from({ length: 9 }, () => undefined));
    expect(await chapter.personFor(anton.userId, asta.id, anton.id)).toBeUndefined();
    expect(await chapter.personFor(asta.userId, anton.id, aksel.id)).toBeNull();
    expect(await chapter.personFor(asta.userId, anton.id, asta.id)).toMatchObject({
      name: 'Anton Example',
    });
    expect(await chapter.removePhoto(anton.userId)).toBe(false);
    expect((await chapter.personFor(asta.userId, anton.id))?.name).toBe('Anton Example');

    // A lead who is paused or removed may do nothing a lead may.
    const invited = { email: 'nora@nucleate.test', role: 'member' as const, userId: undefined };
    expect([
      await chapter.invite(aksel.userId, [invited], now),
      await chapter.invitationsFor(aksel.userId),
      await chapter.cancelInvitations(aksel.userId, [], now),
      await chapter.changeMember(aksel.userId, asta.id, { role: 'member' }, now),
    ]).toEqual([undefined, undefined, undefined, undefined]);
  },
);

it('reads and writes mail settings only for the verified recipient and keeps unbound callers working', async () => {
  const chapter = newChapter();
  const nora = member('Nora Example');
  const carl = member('Carl Example');
  await chapter.loadDemo([nora, carl], now);
  const before = await chapter.mailPreferences(carl.userId, carl.id);
  expect(before?.mention).toBe(true);
  expect(await chapter.mailPreferences(carl.userId, nora.id)).toBeUndefined();
  expect(
    await chapter.changeMailPreference(carl.userId, 'mention', false, nora.id),
  ).toBeUndefined();
  expect(await chapter.mailPreferences(carl.userId)).toEqual(before);
  expect(
    (await chapter.changeMailPreference(nora.userId, 'mention', false, nora.id))?.mention,
  ).toBe(false);
  expect((await chapter.mailPreferences(nora.userId))?.mention).toBe(false);
});

it('keeps redeemed memberships in a separate lead list until they finish naming their profile', async () => {
  const chapter = newChapter();
  const lead = leading('Asta Example');
  const arrival = { ...member(''), email: 'arrival@nucleate.test' };
  const named = member('Nora Example');
  await chapter.loadDemo([lead, arrival, named], now);
  await chapter.crewWorkshop(lead.userId, now);
  expect(await chapter.crewFor(arrival.userId, 'crew-workshop')).toBeUndefined();
  expect(await chapter.eventFor(arrival.userId, 'crew-workshop')).toBeUndefined();
  expect(await chapter.crewFor(named.userId, 'crew-workshop')).toMatchObject({
    memberId: named.id,
  });
  const waiting = () => chapter.awaitingName(lead.userId, lead.id);
  const list = await waiting();
  if (!list || list === 'identity') throw new Error('The lead could not see the registration.');
  const reference = list.members[0]?.reference;
  expect(reference).toEqual(expect.any(String));
  if (!reference) throw new Error('The registration reference is missing.');
  expect(reference).not.toBe(arrival.id);
  expect(list).toEqual({ memberId: lead.id, members: [{ id: arrival.id, reference }] });
  const original = { expectedMember: lead.id, reference };
  expect(await chapter.awaitingName(named.userId, named.id)).toBeUndefined();
  expect(await chapter.awaitingName(lead.userId, named.id)).toBe('identity');
  expect(await chapter.peopleFor(named.userId)).not.toContainEqual(
    expect.objectContaining({ id: arrival.id }),
  );
  expect(
    await chapter.changeMember(lead.userId, arrival.id, { status: 'removed' }, now, {
      ...original,
      expectedMember: named.id,
    }),
  ).toEqual({ refused: 'identity' });
  // Refusing the audit insert must leave the registration present and usable.
  await runInDurableObject(chapter, async (store: ChapterStore, { storage }) => {
    storage.sql.exec(
      "CREATE TRIGGER refuse_receipt BEFORE INSERT ON audit_log WHEN NEW.kind = 'membership-removed' BEGIN SELECT RAISE(ABORT, 'receipt unavailable'); END",
    );
    try {
      await expect(
        store.changeMember(lead.userId, arrival.id, { status: 'removed' }, now, original),
      ).rejects.toThrow('receipt unavailable');
      expect(store.awaitingName(lead.userId, lead.id)).toEqual(list);
    } finally {
      storage.sql.exec('DROP TRIGGER refuse_receipt');
    }
  });
  const removed = await chapter.changeMember(
    lead.userId,
    arrival.id,
    { status: 'removed' },
    now,
    original,
  );
  expect(removed).toMatchObject({ person: { status: 'removed', name: '' } });
  expect(await waiting()).toEqual({ memberId: lead.id, members: [] });
  expect(
    await chapter.changeMember(
      lead.userId,
      arrival.id,
      { status: 'removed' },
      new Date(now.getTime() + 60000),
      original,
    ),
  ).toEqual(removed);
  expect(
    await chapter.changeMember(lead.userId, named.id, { status: 'removed' }, now, original),
  ).toEqual({ refused: 'gone' });
  expect(await chapter.personFor(lead.userId, named.id)).toMatchObject({ name: 'Nora Example' });
  const result = await chapter.invite(
    lead.userId,
    [{ email: arrival.email, role: 'member', userId: arrival.userId }],
    now,
  );
  if (!result || !('invited' in result))
    throw new Error('A removed demo member could not be invited again.');
  const invitationId = result.invited[0]?.id ?? null;
  expect(
    await chapter.join({ userId: arrival.userId, email: arrival.email, invitationId }, now),
  ).toBe(true);
  const next = await waiting();
  if (!next || next === 'identity') throw new Error('The renewed registration is missing.');
  expect(next.members).toHaveLength(1);
  expect(next.members[0]?.reference).not.toBe(reference);
  expect(next.members[0]?.reference).toBe(invitationId);
  expect(await chapter.profileOf(arrival.userId)).toHaveProperty(
    'registrationReference',
    invitationId,
  );
  expect(
    await chapter.changeMember(lead.userId, arrival.id, { status: 'removed' }, now, original),
  ).toEqual({ refused: 'gone' });
  expect(await waiting()).toEqual(next);
  const receipts = await runInDurableObject(chapter, (_, { storage }) =>
    storage.sql
      .exec("SELECT member_id, detail, created_at FROM audit_log WHERE kind = 'membership-removed'")
      .toArray(),
  );
  expect(receipts).toHaveLength(1);
  expect(receipts[0]?.member_id).toBe(lead.id);
  const detail = receipts[0]?.detail;
  if (typeof detail !== 'string') throw new Error('The removal receipt has no details.');
  expect(JSON.parse(detail)).toEqual({ targetId: arrival.id, reference });
  expect(receipts[0]?.created_at).toBe(now.getTime());
  await chapter.saveProfile(
    arrival.userId,
    {
      name: 'New Arrival',
      line: '',
      work: '',
      skills: [],
      wants: [],
      timeZone: null,
      showEmail: false,
    },
    now,
  );
  expect(await waiting()).toEqual({ memberId: lead.id, members: [] });
  expect(
    await chapter.changeMember(lead.userId, arrival.id, { status: 'removed' }, now, original),
  ).toEqual({ refused: 'gone' });
  expect(await chapter.crewFor(arrival.userId, 'crew-workshop')).toMatchObject({
    memberId: arrival.id,
  });
  expect(await chapter.eventFor(arrival.userId, 'crew-workshop')).toMatchObject({
    viewerId: arrival.id,
  });
});

it('changes nobody who has not said their name yet: nothing is written, and the answer is gone', async () => {
  const chapter = newChapter();
  const [asta, nora] = [leading('Asta Example'), member('')];
  await chapter.loadDemo([asta, nora], now);
  await chapter.keepPhoto(nora.userId, jpeg, now);
  for (const change of [{ role: 'lead' }, { status: 'paused' }, { status: 'removed' }] as const) {
    expect(await chapter.changeMember(asta.userId, nora.id, change, now)).toEqual({
      refused: 'gone',
    });
  }
  const [row, photos] = await runInDurableObject(chapter, (_: ChapterStore, state) => [
    state.storage.sql.exec('SELECT role, status FROM members WHERE id = ?', nora.id).one(),
    state.storage.sql.exec('SELECT count(*) AS n FROM photos').one().n,
  ]);
  expect([row, photos]).toEqual([{ role: 'member', status: 'active' }, 1]);
});

it('lets no invitation in a paused member, and lists a removed one in no roster', async () => {
  const chapter = newChapter();
  const [asta, anton, alma] = [
    leading('Asta Example'),
    member('Anton Example'),
    member('Alma Example'),
  ];
  await chapter.loadDemo([asta, anton, alma], now);
  await chapter.changeMember(asta.userId, anton.id, { status: 'paused' }, now);
  await chapter.changeMember(asta.userId, alma.id, { status: 'removed' }, now);

  // An invitation in an address the directory had not tied to him, opened by him: no way back in.
  const email = 'anton.other@nucleate.test';
  const sent = await chapter.invite(asta.userId, [{ email, role: 'lead', userId: undefined }], now);
  const invitationId = sent && 'invited' in sent ? (sent.invited[0]?.id ?? null) : null;
  expect(await chapter.join({ userId: anton.userId, email, invitationId }, now)).toBe(false);
  expect(await chapter.memberOf(anton.userId)).toBeUndefined();
  expect(await chapter.invitationsFor(asta.userId)).toMatchObject([{ email }]);

  expect((await chapter.listMembers()).map(({ name }) => name)).toEqual([
    'Anton Example',
    'Asta Example',
  ]);
});

it('keeps a demo chapter a demo chapter whoever a lead removes: its people’s rows stay', async () => {
  const chapter = newChapter();
  const people = [leading('Asta Example'), member('Alma Example'), member('Anton Example')];
  const [asta, ...others] = people;
  await chapter.loadDemo(people, now);
  for (const other of others) {
    expect(
      await chapter.changeMember(asta?.userId ?? '', other.id, { status: 'removed' }, now),
    ).toMatchObject({ person: { status: 'removed' } });
  }
  // A demo person who is no longer listed is still the mark: the demo data loads again.
  expect(await chapter.loadDemo(others, now)).toBe(true);
  expect(await chapter.listMembers()).toHaveLength(2);
});

it('finds text with FTS5 in the chapter store', async () => {
  const titles = await runInDurableObject(newChapter(), (_: ChapterStore, { storage }) => {
    storage.sql.exec('CREATE VIRTUAL TABLE notes USING fts5(title, body)');
    storage.sql.exec(
      `INSERT INTO notes VALUES ('Welcome', 'How a chapter nucleates'), ('Events', 'Book the room early')`,
    );
    return storage.sql.exec(`SELECT title FROM notes WHERE notes MATCH 'nucleat*'`).toArray();
  });

  expect(titles).toEqual([{ title: 'Welcome' }]);
});

/** Opens a tab's socket for a member, as the live route does: with the asker in its header (story 3.2). */
async function openSocket(
  chapter: DurableObjectStub<ChapterStore>,
  asker: string,
): Promise<WebSocket> {
  const { webSocket } = await chapter.fetch('https://chapter', {
    headers: { Upgrade: 'websocket', [askerHeader]: asker },
  });
  if (!webSocket) throw new Error('The chapter store did not open a websocket.');
  webSocket.accept();
  return webSocket;
}

const nextMessage = (socket: WebSocket) =>
  new Promise<unknown>((resolve) => {
    socket.addEventListener('message', (event) => {
      resolve(event.data);
    });
  });

it('broadcasts to every socket of a chapter, and answers a ping without waking', async () => {
  const chapter = newChapter();
  const asta = { ...member('Asta Example'), role: 'lead' as const };
  await chapter.loadDemo([asta], now);
  const sockets = [await openSocket(chapter, asta.userId), await openSocket(chapter, asta.userId)];

  let received = Promise.all(sockets.map(nextMessage));
  await chapter.broadcast('members.changed');
  expect(await received).toEqual(['members.changed', 'members.changed']);

  await evictDurableObject(chapter);
  const pong = Promise.all(sockets.map(nextMessage));
  for (const socket of sockets) socket.send('ping');
  expect(await pong).toEqual(['pong', 'pong']);
  await expect(evictDurableObject(chapter)).rejects.toThrow();

  received = Promise.all(sockets.map(nextMessage));
  await chapter.broadcast('still here');
  expect(await received).toEqual(['still here', 'still here']);
});

it('answers a stranger nothing through every method that takes an asker, and has eleven that take none', async () => {
  const chapter = newChapter();
  await chapter.loadDemo([{ ...member('Asta Example'), role: 'lead' }], now);
  const everything = () =>
    runInDurableObject(chapter, (_: ChapterStore, { storage }) =>
      [
        'members',
        'teams',
        'invitations',
        'photos',
        'settings',
        'audit_log',
        'tasks',
        'templates',
      ].map((table) => storage.sql.exec(`SELECT * FROM ${table}`).toArray()),
    );
  const before = await everything();
  // Each is bounded another way, which docs/ARCHITECTURE.md, section 4, says: by what the store
  // holds (the five of the second door), by what it answers (a name, one word), or, for the open
  // tabs, by the asker in the request's header (`fetch`), by reaching this chapter's tabs alone
  // (`broadcast`), or by being the runtime's own to call (`webSocketClose`, and `alarm`, which
  // runs inside this store alone and which no stub can call).
  const takeNoAsker = [
    ...['start', 'abandon', 'join', 'loadDemo', 'listMembers'],
    ...['nameKept', 'standingOf', 'fetch', 'broadcast', 'webSocketClose', 'alarm'],
  ];
  const methods = Object.getOwnPropertyNames(ChapterStore.prototype).filter(
    (name) => name !== 'constructor',
  );
  expect(methods).toEqual(expect.arrayContaining(takeNoAsker));
  const takeAnAsker = methods.filter((name) => !takeNoAsker.includes(name));
  expect(takeAnAsker.length).toBeGreaterThanOrEqual(21);

  // A lead elsewhere, asking for whatever a method of that name could be asked for.
  const asked = {
    kind: 'start',
    team: { name: 'Hers', purpose: '' },
    role: 'lead',
    accent: 'blue',
  };
  const whatever = chapter as unknown as Record<string, (...asked: unknown[]) => Promise<unknown>>;
  for (const method of takeAnAsker) {
    const answer = await whatever[method]?.('user-of-another-chapter', asked, now, []);
    expect(answer === undefined || answer === false, `${method} answered a stranger`).toBe(true);
  }
  expect(await everything()).toEqual(before);
});

it('records only the welcome reader and successful actions, even before Home is opened', async () => {
  const store = newChapter();
  await store.start(lead.email, gamma, now);
  await store.join(lead, now);
  const steps = async () => (await store.onboardingFor(lead.userId)) ?? [];
  expect((await steps()).every((step) => !step.done)).toBe(true);
  expect(await store.onboardingFor('stranger')).toBeUndefined();
  const welcome = (await steps()).find((step) => step.kind === 'welcome')?.playbookId ?? '';
  expect(await store.readPlaybook('stranger', welcome)).toBe(false);
  expect(await store.readPlaybook(lead.userId, 'absent')).toBe(false);
  await Promise.all([
    store.readPlaybook(lead.userId, welcome),
    store.readPlaybook(lead.userId, welcome),
  ]);
  expect((await steps()).filter((step) => step.done).map((step) => step.kind)).toEqual(['welcome']);
  const profile = {
    name: 'Greta Example',
    line: '',
    work: '',
    timeZone: null,
    skills: [],
    wants: [],
    showEmail: false,
  };
  await store.saveProfile(lead.userId, profile, now);
  const me = await store.profileOf(lead.userId);
  const started = await store.changeTeams(
    lead.userId,
    { kind: 'start', team: { name: 'Events', purpose: 'Prepare events' } },
    now,
  );
  if (!started || !('teams' in started)) throw new Error('Expected the new team');
  const team = started.teams[0]?.id ?? '';
  await store.changeTeams(lead.userId, { kind: 'add', team, members: [me?.id ?? ''] }, now);
  await store.changeTeams(lead.userId, { kind: 'remove', team, member: me?.id ?? '' }, now);
  const task = (await store.tasksFor(lead.userId))?.tasks[0]?.id ?? '';
  await store.claimTask(lead.userId, task, now);
  await store.giveBackTask(lead.userId, task, 'Another week', now);
  expect((await steps()).filter((step) => !step.done).map((step) => step.kind)).toEqual(['claude']);
  await Promise.all([store.connected(lead.userId), store.connected(lead.userId)]);
  await evictDurableObject(store);
  expect((await steps()).every((step) => step.done)).toBe(true);
  expect(await store.feedFor(lead.userId)).toMatchObject({
    xp: 30,
    mine: [{ kind: 'onboarding', xp: 30 }],
  });
});

it('keeps marks on the same step, preserves earned awards and limits every action to its owner or a lead', async () => {
  const store = newChapter();
  const greta = { ...member('Greta Example'), role: 'lead' as const };
  const nora = member('Nora Example');
  const carl = { ...member('Carl Example'), role: 'coordinator' as const };
  await store.loadDemo([greta, nora, carl], now);
  const id = crypto.randomUUID();
  const add = { kind: 'add' as const, id, title: 'Meet your chapter buddy' };
  const manage = (who: string) => store.manageOnboarding(who, now);
  for (const who of [nora.userId, carl.userId, 'absent']) {
    expect(await manage(who)).toBeUndefined();
    expect(await store.manageOnboarding(who, now, add)).toBeUndefined();
  }
  await store.manageOnboarding(greta.userId, now, add);
  await store.manageOnboarding(greta.userId, now, add);
  const initial = await store.onboardingFor(nora.userId);
  expect(initial).toHaveLength(6);
  for (const step of initial ?? []) {
    if (step.kind !== 'custom') expect(await store.tickCustom(nora.userId, step.id)).toBe(false);
    if (!['custom', 'profile'].includes(step.kind))
      await store.manageOnboarding(greta.userId, now, {
        kind: 'include',
        id: step.id,
        enabled: false,
      });
  }
  const include = (enabled: boolean) =>
    store.manageOnboarding(greta.userId, now, { kind: 'include', id, enabled });
  const first = (initial ?? [])[0];
  if (!first) throw new Error('Expected the profile step');
  await store.manageOnboarding(greta.userId, now, { kind: 'move', id, before: first.id });
  expect((await store.onboardingFor(nora.userId))?.[0]?.id).toBe(id);
  expect(await store.tickCustom('absent', id)).toBe(false);
  expect(await store.tickCustom(carl.userId, id, nora.id)).toBe('member-changed');
  await Promise.all([store.tickCustom(nora.userId, id), store.tickCustom(nora.userId, id)]);
  expect((await store.onboardingFor(carl.userId))?.[0]?.done).toBe(false);
  await include(false);
  expect(await store.tickCustom(carl.userId, id)).toBe(false);
  await include(true);
  await evictDurableObject(store);
  expect((await store.onboardingFor(nora.userId))?.[0]).toMatchObject({ id, done: true });
  for (const who of [nora, carl]) {
    expect(await store.feedFor(who.userId)).toMatchObject({
      xp: 30,
      mine: [{ kind: 'onboarding' }],
    });
  }
});

it('prioritises unfinished members strictly after fourteen days since joining or making progress', async () => {
  const store = newChapter();
  const lead = { ...member('Greta Example'), role: 'lead' as const };
  const paused = { ...member('Nora Example'), status: 'paused' as const };
  const fresh = { ...member(''), createdAt: new Date(now.getTime() + 86400000) };
  await store.loadDemo([lead, paused, fresh], now);
  const read = async (after: number) => {
    const report = await store.manageOnboarding(
      lead.userId,
      new Date(now.getTime() + 14 * 86400000 + after),
    );
    if (!report || report === 'missing') throw new Error('Expected a lead report');
    return report.people;
  };
  expect((await read(0)).map((row) => row.stuck)).toEqual([false, false]);
  expect(await read(1)).toMatchObject([
    { id: lead.id, days: 14, stuck: true, done: 1 },
    { id: fresh.id, days: 13, stuck: false, done: 0 },
  ]);
});

it('restoring an already finished step to an empty checklist credits completion exactly once', async () => {
  const store = newChapter();
  const greta = { ...member('Greta Example'), role: 'lead' as const };
  await store.loadDemo([greta], now);
  const initial = await store.onboardingFor(greta.userId);
  const include = (id: string, enabled: boolean) =>
    store.manageOnboarding(greta.userId, now, { kind: 'include', id, enabled });
  for (const step of initial ?? []) await include(step.id, false);
  expect(await store.feedFor(greta.userId)).toMatchObject({ xp: 0 });
  const profile = initial?.find((step) => step.kind === 'profile');
  if (!profile) throw new Error('Expected the starter profile step');
  await include(profile.id, true);
  await include(profile.id, false);
  await include(profile.id, true);
  expect(await store.feedFor(greta.userId)).toMatchObject({
    xp: 30,
    mine: [{ kind: 'onboarding' }],
  });
});
