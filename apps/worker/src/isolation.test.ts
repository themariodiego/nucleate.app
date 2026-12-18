// The isolation suite (story 2.9; docs/TEST_STRATEGY.md, section 1): every route the Worker lists
// and every tool the connector lists, asked as Alpha's lead for Beta's records, and refused every
// time. Which routes and tools there are is the Worker's own to say, never this file's: one that a
// later story adds is asked here from the day it exists. What a story does add is one of Beta's
// records for each new kind of thing an address names (`ofBeta`), and a body for a route that
// changes a record and takes none that says nothing (`taken`): the suite fails, and says which,
// until it has them. `pnpm check:isolation` runs it.
import { createMcpHandler } from '@modelcontextprotocol/server';
import { addDays, connectorScopes, dateIn } from '@nucleate/shared';
import { perksSchema } from '@nucleate/shared/perks';
import {
  createExecutionContext,
  runDurableObjectAlarm,
  runInDurableObject,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { getTableName, isTable } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as storeSchema from './chapter/schema';
import type { Approval } from './connector/connector';
import { connectorServer } from './connector/tools';
import { demoChapters } from './demo/demo-data';
import { requestMailPreference } from './directory/mail-preference-intents';
import worker from './index';

const origin = 'https://nucleate.test';
const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const json = { 'Content-Type': 'application/json' };
/** Asks the Worker, and waits for what it does after it has answered. */
async function ask(path: string, init?: RequestInit) {
  const after = createExecutionContext();
  const answer = await worker.fetch(new Request(origin + path, init), env, after);
  await waitOnExecutionContext(after);
  return answer;
}

/** A chapter of the demo data, by its short name. */
function demoChapter(slug: string) {
  const chapter = demoChapters.find((one) => one.slug === slug);
  if (!chapter) throw new Error(`The demo data has no chapter “${slug}”.`);
  return chapter;
}
const [alpha, beta] = [demoChapter('alpha'), demoChapter('beta')];
const alphasLead = 'demo-alpha.lead';
/** Whom Beta's lead invites before anything is asked: an address that is in Beta's records alone. */
const guest = 'guest@nucleate.test';
/**
 * Anything that is Beta's: its name and its id, which every id of its people begins with, its
 * people by name and address, its teams by name and id, its guest, and the records made for this
 * suite. Each is looked for as it is written, a dot as a dot.
 */
const wordsOfBeta = () =>
  new RegExp(
    [beta.name, beta.id, guest, ...Object.values(ofBeta)]
      .concat(beta.people.flatMap(({ name, email, userId }) => [name, email, userId]))
      .concat(beta.teams.flatMap(({ name, id }) => [name, id]))
      .map((words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|'),
  );

/** Signs a demo person in through the demo door. What their browser sends with a request of the app's own page. */
async function signedInAs(person: string) {
  const door = await ask(`/api/demo/session/${person}`, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const [cookie = ''] = door.headers.getSetCookie();
  return { Origin: origin, Cookie: cookie.split(';', 1).join() };
}

/** Asks as a signed-in person's page does: with a body that says nothing, unless one is given, where a request has one. */
const asked = (as: Record<string, string>, method: string, path: string, body: unknown = {}) =>
  ask(path, {
    method,
    headers: { ...as, ...json },
    body: method === 'GET' ? null : JSON.stringify(body),
  });

/**
 * One of Beta's own records for each kind of thing an address of a chapter names, by the word
 * before the id's place: `people/:id` is asked for a person of Beta's. Real ones, made in Beta by
 * Beta's own people before anything is asked, so that every refusal is of something that is there.
 */
const ofBeta: Record<string, string> = {
  people: 'member-demo-beta.member1',
  publications: 'beta-welcome',
  events: 'beta-welcome',
  proposals: 'beta-lab',
  'proposal-reviews': 'beta-lab',
  'event-drafts': 'beta-draft',
  playbooks: 'demo-beta-meetup',
  feed: 'publication-beta-welcome',
  members: 'member-demo-beta.member1',
  requests: 'member-demo-beta.member1',
  shares: 'member-demo-beta.lead',
  teams: beta.teams[1]?.id ?? '',
  releases: '99.9.9',
};

/** A season's name and days, from a month after today to the month after, wherever a chapter is. */
const seasonDays = () => {
  const first = addDays(dateIn(new Date(), 'UTC'), 30);
  return { name: 'Spring push', first, last: addDays(first, 30) };
};

/**
 * A body that a route takes, by the route as the Worker lists it, so that what is refused is the
 * record, or Beta's name, and not the words. A route that is not here is asked with a body that
 * says nothing of its own; one that then answers 400 fails its test, which says to add it.
 */
const taken: Record<string, () => unknown> = {
  'PUT /api/c/:chapter/events/:id/crew': () => ({
    kind: 'checklist',
    expectedMember: 'member-demo-alpha.lead',
  }),
  'POST /api/c/:chapter/proposal-reviews/:id': () => ({
    expectedMember: 'member-demo-alpha.lead',
    action: 'approve',
    base: 0,
  }),
  'POST /api/c/:chapter/event-drafts': () => ({
    expectedMember: 'member-demo-alpha.lead',
    id: crypto.randomUUID(),
    title: 'Volunteer welcome',
  }),
  'PUT /api/c/:chapter/event-drafts/:id': () => ({
    expectedMember: 'member-demo-alpha.lead',
    base: 0,
    publish: false,
    title: 'Welcome',
    description: '',
    audience: '',
    location: '',
    startsAt: '2028-04-15T12:00:00.000Z',
    endsAt: '2028-04-15T13:00:00.000Z',
    capacity: 0,
  }),
  'PUT /api/c/:chapter/events/:id/signup': () => ({
    expectedMember: 'member-demo-alpha.lead',
    joined: true,
  }),
  'POST /api/c/:chapter/notifications/:id/read': () => ({
    expectedMember: 'member-demo-alpha.lead',
  }),
  'POST /api/c/:chapter/proposals': () => ({
    id: crypto.randomUUID(),
    expectedMember: 'member-demo-alpha.lead',
    title: 'Desk',
    goal: 'Welcome visitors',
    audience: 'Members',
    roughDate: '2027-03-12',
    needs: 'A table',
    budgetMinor: 0,
    currency: 'DKK',
  }),
  'POST /api/c/:chapter/playbooks': () => ({
    id: crypto.randomUUID(),
    content: { title: 'Desk', category: 'Events', purpose: 'Set up.', body: 'Bring name tags.' },
  }),
  'PUT /api/c/:chapter/playbooks/:id': () => ({ base: 1, restore: 1 }),
  'PUT /api/c/:chapter/playbooks/:id/suggestions': () => ({
    id: crypto.randomUUID(),
    body: 'Add name tags.',
  }),
  'PATCH /api/c/:chapter/people/:id': () => ({ role: 'member' }),
  // A lead's correction of a member's XP (story 8.1).
  'PUT /api/c/:chapter/people/:id/xp-corrections/:correction': () => ({
    xp: 5,
    reason: 'Helped at the stand.',
  }),
  'POST /api/c/:chapter/teams/:team/members': () => ({ members: [ofBeta.members] }),
  'PUT /api/c/:chapter/teams/:team/coordinator': () => ({ member: ofBeta.members }),
  'POST /api/c/:chapter/teams/:team/requests/:member': () => ({ accept: true }),
  'PUT /api/c/:chapter/tasks/:id': () => ({ state: 'declined' }),
  'POST /api/c/:chapter/tasks/:id/give-back': () => ({ reason: 'Somebody else took it on.' }),
  'POST /api/c/:chapter/tasks/:id/assign': () => ({ member: ofBeta.members }),
  'POST /api/c/:chapter/tasks/:id/submit': () => ({
    note: 'Done, as asked.',
    links: ['https://example.com/proof'],
  }),
  'POST /api/c/:chapter/tasks/:id/send-back': () => ({ comment: 'Add the photos.' }),
  'PUT /api/c/:chapter/feed/:id/cheer': () => ({ on: true }),
  'PUT /api/c/:chapter/feed/:id/comments': () => ({ id: crypto.randomUUID(), body: 'Well done.' }),
  'POST /api/c/:chapter/tasks/:id/comments': () => ({ body: 'Looks good to me.' }),
  // A template of Beta's lead's words (story 3.8), kept for the next task like it.
  'POST /api/c/:chapter/templates': () => ({
    ...{ title: 'Order catering for an event', why: '', done: '', size: 'small' },
    ...{ teamId: ofBeta.teams, playbookId: null },
  }),
  'PUT /api/c/:chapter/tasks/:id/comments/:comment': () => ({ body: 'Looks good to me.' }),
  // Days pass in a chapter, for the local app's tests (story 3.7): behind the membership check.
  'POST /api/demo/c/:chapter/days-pass': () => ({ days: 1 }),
  // A focus session (story 7.1), and minutes that pass for one in the local app's tests.
  'POST /api/c/:chapter/sessions': () => ({
    ...{ id: crypto.randomUUID(), label: 'Read the guidelines', taskId: null, minutes: 25 },
  }),
  'POST /api/demo/c/:chapter/session-minutes-pass': () => ({ minutes: 1 }),
  // A member's weekly goal (story 7.4): another than the one Beta's member set.
  'PUT /api/c/:chapter/sessions/goal': () => ({ hours: 9 }),
  // A member's choice about Rank (story 8.2): the other one than Beta's member made.
  'PUT /api/c/:chapter/rank/choice': () => ({ takingPart: true }),
  // A season of Rank (story 8.4), under an id of its own, a month from now in any time zone.
  'POST /api/c/:chapter/rank/seasons': () => ({ ...seasonDays(), id: crypto.randomUUID() }),
  // A perk (story 8.5), under an id of its own.
  'POST /api/c/:chapter/perks': () => ({
    id: crypto.randomUUID(),
    name: 'Lab tour',
    what: 'A guided tour of a partner’s lab.',
    rule: { by: 'role', role: 'member' },
  }),
  // A member's Growth record line edit and lead share (story 9.1).
  'PUT /api/c/:chapter/record/entry': () => ({
    key: 'task:demo-beta-finished',
    text: 'Rewritten line',
  }),
  'PUT /api/c/:chapter/record/shares/:id': () => ({ shared: true }),
  // Season goals (story 9.2), under an id of its own.
  'POST /api/c/:chapter/goals': () => ({
    id: crypto.randomUUID(),
    title: 'Lead an autumn workshop',
    note: '',
    sharedWithLeads: false,
  }),
  'PATCH /api/c/:chapter/goals/:id': () => ({ sharedWithLeads: true }),
  'POST /api/c/:chapter/goals/:id/tasks': () => ({ taskId: ofBeta.tasks }),
  // 1:1s (story 9.3): plan, edit, add action item, and turn action item into a task.
  'POST /api/c/:chapter/one-on-ones': () => ({
    id: crypto.randomUUID(),
    partnerId: ofBeta.members,
    date: '2027-02-18',
    agenda: 'Review mentoring goals.',
  }),
  'PATCH /api/c/:chapter/one-on-ones/:id': () => ({ agenda: 'Updated agenda.' }),
  'POST /api/c/:chapter/one-on-ones/:id/action-items': () => ({
    id: crypto.randomUUID(),
    text: 'Draft outreach email',
  }),
  'POST /api/c/:chapter/one-on-ones/:id/action-items/:itemId/task': () => ({
    requestId: crypto.randomUUID(),
    title: 'Draft outreach email',
    why: 'Partners need notice.',
    done: 'Email sent.',
    size: 'small',
    due: null,
    assigneeId: null,
  }),
  // An opportunity (story 9.4), and saving one.
  'POST /api/c/:chapter/opportunities': () => ({
    id: crypto.randomUUID(),
    title: 'Summer Biotech Intern',
    kind: 'internship',
    link: 'https://example.com/internship',
    closingDate: addDays(dateIn(new Date(), 'UTC'), 14),
  }),
  'PUT /api/c/:chapter/opportunities/:id/save': () => ({ saved: true }),
  // Partners pipeline (story 10.4): create, import, update, add contact.
  'POST /api/c/:chapter/partners': () => ({
    requestId: crypto.randomUUID(),
    name: 'Beta Biotech Example',
    ask: 'Annual venue support',
    ownerId: ofBeta.members,
    stage: 'lead',
    contacts: [
      {
        name: 'Soren Example',
        role: 'Partner Lead',
        email: 'soren@example.org',
        source: 'Nordic Summit',
      },
    ],
  }),
  'POST /api/c/:chapter/partners/import': () => ({
    requestId: crypto.randomUUID(),
    defaultSource: 'Imported from beta.csv',
    rows: [{ organisation: 'Beta Imported Org', ownerId: ofBeta.members }],
  }),
  'PATCH /api/c/:chapter/partners/:id': () => ({ stage: 'contacted' }),
  'POST /api/c/:chapter/partners/:id/contacts': () => ({
    requestId: crypto.randomUUID(),
    name: 'Freja Example',
    role: 'Director',
    email: 'freja@example.org',
    source: 'Warm intro',
  }),
  'POST /api/c/:chapter/partners/:id/contact-logs': () => ({
    requestId: crypto.randomUUID(),
    contactDate: dateIn(new Date(), 'UTC'),
    summary: 'Follow-up call on sponsorship',
  }),
  // App feedback (stories 10.1 and 10.2).
  'POST /api/c/:chapter/feedback': () => ({
    clientId: crypto.randomUUID(),
    kind: 'idea',
    body: 'Isolation test feedback.',
    page: '/beta/board',
    appVersion: '0.1.0',
    shareNameWithMaintainers: false,
  }),
  'PATCH /api/c/:chapter/feedback/:id': () => ({
    status: 'planned',
    reply: 'Planned in isolation test.',
  }),
  'POST /api/c/:chapter/feedback/:id/pass': () => ({}),
  // Slack updates (story 11.4).
  'PUT /api/c/:chapter/slack': () => ({
    webhookUrl: 'https://hooks.slack.com/services/T0ISOLATION/B0ISOLATION/IsolationSecret1234',
  }),
  'POST /api/c/:chapter/slack/test': () => ({}),
  // File links attached to tasks, playbooks and events (story 11.6).
  'POST /api/c/:chapter/tasks/:id/links': () => ({
    clientId: crypto.randomUUID(),
    url: 'https://docs.google.com/document/d/isolation-task/edit',
    title: 'Isolation task doc',
  }),
  'POST /api/c/:chapter/playbooks/:id/links': () => ({
    clientId: crypto.randomUUID(),
    url: 'https://docs.google.com/presentation/d/isolation-playbook/edit',
    title: 'Isolation playbook slides',
  }),
  'POST /api/c/:chapter/events/:id/links': () => ({
    clientId: crypto.randomUUID(),
    url: 'https://drive.google.com/drive/folders/isolation-event',
    title: 'Isolation event folder',
  }),
  'PATCH /api/c/:chapter/links/:id': () => ({ title: 'Renamed in isolation test' }),
  // Chapter data imports (story 11.5; N4).
  'POST /api/c/:chapter/imports/members/preview': () => ({
    people: [{ email: 'import.guest@nucleate.test', role: 'member' }],
  }),
  'POST /api/c/:chapter/imports/members': () => ({
    requestId: crypto.randomUUID(),
    people: [{ email: 'import.guest@nucleate.test', role: 'member' }],
  }),
  'POST /api/c/:chapter/imports/events': () => ({
    requestId: crypto.randomUUID(),
    events: [{ title: 'Past Beta Mixer', date: '2025-10-10', attendance: 25 }],
  }),
  // Release notes opt-in and lead send (story 12.3).
  'PUT /api/c/:chapter/releases/preference': () => ({ optedIn: true }),
  'POST /api/c/:chapter/releases/:version/send': () => ({ previewed: true }),
  // Outside a chapter, where Beta is named in the body beside these: a link for Alpha's own lead.
  'POST /api/sign-in/links': () => ({ email: alpha.people[0]?.email }),
};

/**
 * All that is Beta's: every table of its store with its rows, and of the directory its own rows
 * and its people's: who they are, their sessions, what they approved for the connector, and the
 * emails that wait for them and for whom they invited.
 */
async function allOfBeta() {
  const store = await runInDurableObject(env.CHAPTER.getByName(beta.id), (_, { storage }) => {
    const tables = storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
      .toArray()
      // The runtime's own tables are not the chapter's, and are not to be read.
      .filter(({ name }) => !name.startsWith('_cf_'));
    return Object.fromEntries(
      tables.map(({ name }) => [name, storage.sql.exec(`SELECT * FROM "${name}"`).toArray()]),
    );
  });
  const people = beta.people.map(({ userId }) => userId);
  const rows = async (table: string, column: string, values: string[]) =>
    (
      await env.DIRECTORY.prepare(
        `SELECT * FROM ${table} WHERE "${column}" IN (${values.map(() => '?').join()}) ORDER BY "${column}", 1`,
      )
        .bind(...values)
        .all()
    ).results;
  const kept = await env.DIRECTORY.prepare('SELECT * FROM connector_records ORDER BY key').all();
  const directory = {
    chapters: await rows('chapters', 'id', [beta.id]),
    memberships: await rows('memberships', 'chapter_id', [beta.id]),
    invitations: await rows('invitations', 'chapter_id', [beta.id]),
    users: await rows('users', 'id', people),
    sessions: await rows('sessions', 'user_id', people),
    // What the connector keeps of a member is under a key that names them: `grant:<user>:…`.
    approvals: kept.results.filter(({ key }) => people.includes(String(key).split(':')[1] ?? '')),
    mailReceipts: await rows('mail_receipts', 'chapter_id', [beta.id]),
    mailPreferenceIntents: await rows('mail_preference_intents', 'chapter_id', [beta.id]),
    outbox: await rows('outbox', 'to', [guest, ...beta.people.map(({ email }) => email)]),
  };
  return { store, directory };
}

/**
 * A member lets a client in through the connector, as far as the directory keeps it: a client
 * registers, the consent screen is opened for the member, and the member allows it.
 */
async function approvedFor(member: Record<string, string>, chapter: string) {
  const redirectUri = 'http://127.0.0.1:8976/callback';
  const registered = await ask('/oauth/register', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      client_name: 'Claude',
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'none',
    }),
  });
  const { client_id: clientId } = await registered.json<{ client_id: string }>();
  const verifier = new TextEncoder().encode(crypto.randomUUID() + crypto.randomUUID());
  const challenge = new Uint8Array(await crypto.subtle.digest('SHA-256', verifier));
  const request = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: btoa(String.fromCharCode(...challenge)).replace(/[+/=]/g, (sign) =>
      sign === '+' ? '-' : sign === '/' ? '_' : '',
    ),
    code_challenge_method: 'S256',
    state: 'the-state-the-client-set-out-with',
    resource: `${origin}/mcp`,
    scope: 'identity',
  });
  const consent = `/api/c/${chapter}/connector/consent`;
  const screen = await ask(`${consent}?${request.toString()}`, { headers: member });
  const { handle } = await screen.json<{ handle: string }>();
  const kept = screen.headers.getSetCookie().map((cookie) => cookie.split(';', 1).join());
  return ask(consent, {
    method: 'POST',
    headers: { ...member, ...json, Cookie: [member.Cookie, ...kept].join('; ') },
    body: JSON.stringify({ handle, allow: true }),
  });
}

let before: Awaited<ReturnType<typeof allOfBeta>>;
let lead: Record<string, string>;
/**
 * The two namespaces of the chapter stores that the runtime offers: the Worker's binding, and the
 * loopback binding of the store's class, which every request's context and `cloudflare:workers`
 * hand out without being asked (chapter/doors.test.ts). Every way to a store from either is
 * watched while Alpha's lead asks.
 */
const watched = () =>
  [env.CHAPTER, exports.ChapterStore].map((stores) => ({
    getByName: vi.spyOn(stores, 'getByName'),
    get: vi.spyOn(stores, 'get'),
    jurisdiction: vi.spyOn(stores, 'jurisdiction'),
  }));
let ways: ReturnType<typeof watched>;
/** The stores that were reached, by the chapter's id, through the binding or round it. */
const reached = () =>
  ways.flatMap(({ getByName, get, jurisdiction }) => {
    expect(get, 'A store reached by an id').not.toHaveBeenCalled();
    expect(jurisdiction, 'A store reached by a jurisdiction').not.toHaveBeenCalled();
    return getByName.mock.calls.map(([chapterId]) => chapterId);
  });

beforeAll(async () => {
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seedToken })).status).toBe(204);
  const [betasLead, birk] = [await signedInAs('beta.lead'), await signedInAs('beta.member1')];
  // Birk has a photo, asks to join a team, comments on a task and is in a focus session; Beta's
  // lead invites a guest, keeps a draft and saves a template.
  const photo = await ask('/api/c/beta/me/photo', {
    method: 'PUT',
    headers: { ...birk, 'Content-Type': 'image/jpeg' },
    body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
  });
  const request = await asked(birk, 'POST', `/api/c/beta/teams/${ofBeta.teams}/requests`);
  const invited = await ask('/api/c/beta/invitations', {
    method: 'POST',
    headers: { ...betasLead, ...json },
    body: JSON.stringify({ people: [{ email: guest, role: 'member' }] }),
  });
  const draft = await asked(betasLead, 'POST', '/api/c/beta/tasks', {
    ...{ title: 'A draft of Beta’s lead', why: '', done: '', size: 'small', state: 'draft' },
    ...{ teamId: ofBeta.teams, due: null, playbookId: null },
  });
  // On one of the tasks every chapter starts with, which is on Beta's board.
  const comment = await asked(birk, 'POST', '/api/c/beta/tasks/demo-task-1/comments', {
    body: 'Who takes this one?',
  });
  const template = await asked(betasLead, 'POST', '/api/c/beta/templates', {
    ...{ title: 'A template of Beta’s lead', why: '', done: '', size: 'small' },
    ...{ teamId: ofBeta.teams, playbookId: null },
  });
  ofBeta.sessions = crypto.randomUUID();
  const session = await asked(birk, 'POST', '/api/c/beta/sessions', {
    ...{ id: ofBeta.sessions, label: 'Plan Beta’s lab visit', taskId: null, minutes: null },
  });
  const goal = await asked(birk, 'PUT', '/api/c/beta/sessions/goal', { hours: 7 });
  // Birk leaves Beta's Rank (story 8.2): a choice of his that must stand.
  const choice = await asked(birk, 'PUT', '/api/c/beta/rank/choice', { takingPart: false });
  // Beta's lead starts a season of Rank (story 8.4): a season of Beta's that must stand.
  ofBeta.seasons = crypto.randomUUID();
  const started = await asked(betasLead, 'POST', '/api/c/beta/rank/seasons', {
    ...seasonDays(),
    id: ofBeta.seasons,
  });
  // Beta's lead lists a perk for members, and Birk asks for it (story 8.5): both must stand.
  ofBeta.perks = crypto.randomUUID();
  const perk = await asked(betasLead, 'POST', '/api/c/beta/perks', {
    id: ofBeta.perks,
    name: 'Beta’s lab tour',
    what: 'A guided tour of Beta’s partner lab.',
    rule: { by: 'role', role: 'member' },
  });
  const perkAsked = await asked(birk, 'PUT', `/api/c/beta/perks/${ofBeta.perks}/request`);
  const betasPerks = await (await asked(betasLead, 'GET', '/api/c/beta/perks')).json();
  ofBeta['perk-requests'] = perksSchema.parse(betasPerks).requests[0]?.id ?? '';
  // Beta's lead plans a 1:1 with Birk and adds an action item (story 9.3): both must stand.
  ofBeta['one-on-ones'] = crypto.randomUUID();
  const oneOnOne = await asked(betasLead, 'POST', '/api/c/beta/one-on-ones', {
    id: ofBeta['one-on-ones'],
    partnerId: ofBeta.members,
    date: '2027-02-18',
    agenda: 'Beta’s private 1:1 agenda',
  });
  ofBeta['action-items'] = crypto.randomUUID();
  const actionItem = await asked(
    betasLead,
    'POST',
    `/api/c/beta/one-on-ones/${ofBeta['one-on-ones']}/action-items`,
    { id: ofBeta['action-items'], text: 'Beta’s private action item' },
  );
  // Beta's member posts and saves an opportunity (story 9.4): both must stand.
  ofBeta.opportunities = crypto.randomUUID();
  const opportunity = await asked(birk, 'POST', '/api/c/beta/opportunities', {
    id: ofBeta.opportunities,
    title: 'Beta’s research grant',
    kind: 'grant',
    link: 'https://example.com/beta-grant',
    closingDate: addDays(dateIn(new Date(), 'UTC'), 14),
  });
  const opportunitySaved = await asked(
    birk,
    'PUT',
    `/api/c/beta/opportunities/${ofBeta.opportunities}/save`,
    { saved: true },
  );
  // Beta's lead corrects Birk's XP (story 8.1): an entry of his ledger that must stand.
  ofBeta['xp-corrections'] = crypto.randomUUID();
  const correction = await asked(
    betasLead,
    'PUT',
    `/api/c/beta/people/${ofBeta.people}/xp-corrections/${ofBeta['xp-corrections']}`,
    { xp: 4, reason: 'Ran Beta’s stand at the fair.' },
  );
  // Birk rewrites his Beta record line and shares his record with Beta's lead (story 9.1): both must stand.
  const recordEdit = await asked(birk, 'PUT', '/api/c/beta/record/entry', {
    key: 'role:chapter:member',
    text: 'Active volunteer in Beta chapter',
  });
  const recordShare = await asked(birk, 'PUT', `/api/c/beta/record/shares/${ofBeta.shares}`, {
    shared: true,
  });
  // Birk sets a season goal in Beta and links a task to it (story 9.2): both must stand.
  const seasonGoal = await asked(birk, 'POST', '/api/c/beta/goals', {
    id: crypto.randomUUID(),
    title: 'Beta’s workshop goal',
    note: 'Private plan in Beta.',
    sharedWithLeads: true,
  });
  const seasonGoalPayload = await seasonGoal.clone().json<{ goals: { id: string }[] }>();
  ofBeta.goals = seasonGoalPayload.goals[0]?.id ?? '';
  const linkedGoalTask = await asked(birk, 'POST', `/api/c/beta/goals/${ofBeta.goals}/tasks`, {
    taskId: 'demo-beta-task-1',
  });
  // Beta's lead adds a partner organisation with a business contact (story 10.4): both must stand.
  const betaPartner = await asked(betasLead, 'POST', '/api/c/beta/partners', {
    requestId: crypto.randomUUID(),
    name: 'Beta Sponsor Org',
    ask: 'Sponsor Beta symposium',
    ownerId: 'member-demo-beta.lead',
    stage: 'proposal',
    contacts: [
      {
        name: 'Henrik Sample',
        role: 'VP',
        email: 'henrik@example.org',
        source: 'Beta conference',
      },
    ],
  });
  // Birk sends app feedback in Beta (stories 10.1 and 10.2): it must stand private to Beta.
  const feedbackSent = await asked(birk, 'POST', '/api/c/beta/feedback', {
    clientId: crypto.randomUUID(),
    kind: 'idea',
    body: 'Beta’s private feedback note.',
    page: '/beta/board',
    appVersion: '0.1.0',
    shareNameWithMaintainers: false,
  });
  // Birk attaches a Google Doc link to a task in Beta (story 11.6): it must stand private to Beta.
  const betaFileLink = await asked(birk, 'POST', '/api/c/beta/tasks/demo-beta-task-1/links', {
    clientId: crypto.randomUUID(),
    url: 'https://docs.google.com/document/d/beta-only-doc/edit',
    title: 'Beta planning notes',
  });
  expect(
    [
      photo,
      request,
      invited,
      draft,
      comment,
      template,
      session,
      goal,
      correction,
      choice,
      started,
      perk,
      perkAsked,
      oneOnOne,
      actionItem,
      opportunity,
      opportunitySaved,
      recordEdit,
      recordShare,
      seasonGoal,
      linkedGoalTask,
      betaPartner,
      feedbackSent,
      betaFileLink,
    ].map(({ status }) => status),
  ).toEqual([
    200, 200, 201, 201, 201, 201, 201, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200,
    200, 200, 200, 200, 200,
  ]);
  const betaFileLinkBody = await betaFileLink.json<{ links: { id: string }[] }>();
  ofBeta.links = betaFileLinkBody.links[0]?.id ?? '';
  const betaPartnerBody = await betaPartner.json<{
    partner: { id: string; contacts: { id: string }[] };
  }>();
  ofBeta.partners = betaPartnerBody.partner.id;
  ofBeta.contacts = betaPartnerBody.partner.contacts[0]?.id ?? '';
  ofBeta.steps = crypto.randomUUID();
  expect(
    (
      await asked(betasLead, 'PATCH', '/api/c/beta/onboarding/manage', {
        kind: 'add',
        id: ofBeta.steps,
        title: 'Meet a buddy',
      })
    ).status,
  ).toBe(200);
  const mention = await asked(betasLead, 'POST', '/api/c/beta/tasks/demo-beta-task-1/comments', {
    body: 'Thanks @[member-demo-beta.member1]',
  });
  expect(mention.status).toBe(201);
  const told = await asked(birk, 'GET', '/api/c/beta/notifications');
  ofBeta.notifications =
    (await told.json<{ notifications: { id: string }[] }>()).notifications[0]?.id ?? '';
  ofBeta.comments = (await comment.json<{ id: string }>()).id;
  ofBeta.templates = (await template.json<{ id: string }>()).id;
  expect((await approvedFor(birk, beta.slug)).status).toBe(200);
  ofBeta.photos = (await photo.json<{ photo: string }>()).photo;
  ofBeta.tasks = (await draft.json<{ id: string }>()).id;
  ofBeta.invitations =
    (await invited.json<{ invitations: { id: string }[] }>()).invitations[0]?.id ?? '';
  ofBeta.feedback = (await feedbackSent.json<{ items: { id: string }[] }>()).items[0]?.id ?? '';
  // Beta's lead configures Slack updates and sends a test post (story 11.4).
  expect(
    (
      await asked(betasLead, 'PUT', '/api/c/beta/slack', {
        webhookUrl: 'https://hooks.slack.com/services/T0BETA001/B0BETA001/BetaSecretToken9999',
      })
    ).status,
  ).toBe(200);
  expect((await asked(betasLead, 'POST', '/api/c/beta/slack/test', {})).status).toBe(200);
  await runDurableObjectAlarm(env.CHAPTER.getByName(beta.id));
  await requestMailPreference(env, beta.id, 'demo-beta.member1', 'mention', false);
  before = await allOfBeta();
  expect(before.directory.mailReceipts).toContainEqual(
    expect.objectContaining({
      chapter_id: beta.id,
      user_id: 'demo-beta.member1',
      kind: 'mention',
    }),
  );
  expect(before.directory.mailPreferenceIntents).toContainEqual(
    expect.objectContaining({
      chapter_id: beta.id,
      user_id: 'demo-beta.member1',
      kind: 'mention',
      enabled: 0,
    }),
  );
});
beforeEach(async () => {
  // A session of its own for each ask: one of the routes ends the session it is asked with.
  lead = await signedInAs('alpha.lead');
  ways = watched();
});
afterEach(async () => {
  vi.restoreAllMocks();
  // Whatever was asked, and however it was answered: nothing of Beta's is other than it was.
  expect(await allOfBeta()).toEqual(before);
});

/** The ways a browser's page asks: one to read, and four to change. */
const everyWay = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
/** Every address the Worker answers at, once for each way of asking: a handler for any way is asked in each. */
const listed = [
  ...new Set(
    worker.routes.flatMap(({ method, path }) =>
      (method === 'ALL' ? everyWay : [method]).map((one) => `${one} ${path}`),
    ),
  ),
].map((route) => {
  const [method = '', path = ''] = route.split(' ');
  // Named whole, as the Worker lists it: a test's name is what a failed check says of a route.
  return [route, { method, path }] as const;
});
const ofAChapter = listed.filter(([, { path }]) => path.startsWith('/api/c/:chapter/'));
const elsewhere = listed.filter((route) => !ofAChapter.includes(route));

/**
 * The address a route is asked at. In a chapter's address the chapter stands by its short name,
 * and every other name's place takes one of Beta's own records: found by the word before it
 * (`people/:id`), or by its own name where one name follows another (`teams/:team/:member`). A
 * kind of thing this suite has nothing of Beta's for fails here, and says so. Outside a chapter
 * every name's place takes `named`, Beta's short name or its id. A name's place is read in every
 * shape the router knows: plain, optional (`:id?`) and with a pattern (`:id{[0-9]+}`).
 */
function addressOf(path: string, chapter?: string, named = beta.slug, records = ofBeta) {
  const parts = path.split('/');
  const filled = parts.map((part, at) => {
    if (part === '*') return 'anything';
    if (!part.startsWith(':')) return part;
    const [name = ''] = part.slice(1).split(/[?{]/);
    if (!chapter) return named;
    if (name === 'chapter') return chapter;
    const before = parts[at - 1] ?? '';
    const kind = before.startsWith(':') ? `${name}s` : before;
    const record = records[kind];
    if (!record) throw new Error(`Give ofBeta one of Beta’s own records for “${kind}”.`);
    return record;
  });
  return filled.join('/');
}

/** What the connector's own server answers one request of the protocol, acting for an approval: a result, or an error. */
async function connectorAnswers(approval: Approval, method: string, params: object = {}) {
  const request = new Request(`${origin}/mcp`, {
    method: 'POST',
    headers: { ...json, Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const handler = createMcpHandler(() => connectorServer(env, origin, approval));
  const said = await (await handler.fetch(request)).text();
  // One event of a stream, or plain JSON.
  const [, data = said] = /^data: (.*)$/m.exec(said) ?? [];
  return JSON.parse(data) as { result?: Record<string, unknown>; error?: { code: number } };
}
const connectorSays = async (...asked: Parameters<typeof connectorAnswers>) =>
  (await connectorAnswers(...asked)).result;

interface Tool {
  name: string;
  inputSchema: { properties?: Record<string, { type?: string; enum?: unknown[] }> };
}
/** Every tool the connector lists, as its server lists them to a client. */
const { tools } = (await connectorSays(
  { userId: alphasLead, chapterId: alpha.id, scopes: [...connectorScopes] },
  'tools/list',
)) as { tools: Tool[] };
/** A call that names Beta in every free-text word the tool takes (and valid typed defaults), plus chapter fields. */
const forBeta = ({ name, inputSchema }: Tool) => ({
  name,
  arguments: {
    ...Object.fromEntries(
      Object.entries(inputSchema.properties ?? {}).map(([word, schema]) => [
        word,
        Array.isArray(schema.enum) && schema.enum.length > 0
          ? schema.enum[0]
          : schema.type === 'boolean'
            ? false
            : schema.type === 'array'
              ? ['https://example.com/proof']
              : beta.id,
      ]),
    ),
    chapter: beta.slug,
    chapterId: beta.id,
  },
});

it('fills every shape of a name’s place in an address: one straight after another, an optional one, one with a pattern', () => {
  const [team, member] = [ofBeta.teams, ofBeta.members];
  expect(addressOf('/api/c/:chapter/teams/:team/:member', 'beta')).toBe(
    `/api/c/beta/teams/${team}/${member}`,
  );
  expect(addressOf('/api/c/:chapter/people/:id?', 'beta')).toBe(`/api/c/beta/people/${member}`);
  expect(addressOf('/api/c/:chapter/teams/:team{[a-z0-9-]+}/members', 'beta')).toBe(
    `/api/c/beta/teams/${team}/members`,
  );
  expect(addressOf('/api/c/:chapter/files/*', 'beta')).toBe('/api/c/beta/files/anything');
  // A kind of thing the suite has nothing of Beta's for is not asked with a made-up word.
  expect(() => addressOf('/api/c/:chapter/unknown/:id', 'beta')).toThrow(/“unknown”/);
});

it('asks the routes of every story so far, and a tool', () => {
  expect(listed.map(([route]) => route)).toEqual(
    expect.arrayContaining([
      'GET /api/c/:chapter/me',
      'GET /api/c/:chapter/teams',
      'GET /api/c/:chapter/photos/:id',
      'POST /api/c/:chapter/invitations/:id/resend',
      'PATCH /api/c/:chapter/people/:id',
      'POST /api/c/:chapter/teams/:team/requests/:member',
      'PATCH /api/c/:chapter/settings',
      'POST /api/c/:chapter/tasks',
      'PUT /api/c/:chapter/tasks/:id',
      'POST /api/c/:chapter/tasks/:id/claim',
      'POST /api/c/:chapter/tasks/:id/assign',
      'POST /api/c/:chapter/tasks/:id/submit',
      'GET /api/c/:chapter/notifications',
      'GET /api/c/:chapter/feed',
      'GET /api/c/:chapter/proposal-reviews',
      'GET /api/c/:chapter/proposal-reviews/:id',
      'POST /api/c/:chapter/proposal-reviews/:id',
      'GET /api/c/:chapter/event-drafts',
      'GET /api/c/:chapter/event-drafts/:id',
      'POST /api/c/:chapter/event-drafts',
      'PUT /api/c/:chapter/event-drafts/:id',
      'GET /api/c/:chapter/proposals',
      'POST /api/c/:chapter/proposals',
      'GET /api/c/:chapter/proposals/:id',
      'GET /api/c/:chapter/events',
      'GET /api/c/:chapter/events/:id',
      'GET /api/c/:chapter/events/:id/calendar',
      'GET /api/c/:chapter/events/:id/crew',
      'PUT /api/c/:chapter/events/:id/crew',
      'POST /api/demo/c/:chapter/crew-workshop',
      'PUT /api/c/:chapter/events/:id/signup',
      'POST /api/demo/c/:chapter/sample-event',
      'POST /api/demo/c/:chapter/sample-publications',
      'POST /api/c/:chapter/playbooks',
      'PUT /api/c/:chapter/playbooks/:id',
      'GET /api/c/:chapter/playbooks/:id/versions',
      'GET /api/c/:chapter/playbooks/:id/suggestions',
      'PUT /api/c/:chapter/playbooks/:id/suggestions',
      'PUT /api/c/:chapter/feed/:id/cheer',
      'GET /api/c/:chapter/feed/:id/comments',
      'PUT /api/c/:chapter/feed/:id/comments',
      'GET /api/c/:chapter/feed/publications/:id',
      'POST /api/c/:chapter/tasks/:id/still-on-it',
      'POST /api/c/:chapter/tasks/:id/snooze',
      'POST /api/c/:chapter/templates',
      'DELETE /api/c/:chapter/templates/:id',
      'POST /api/demo/c/:chapter/days-pass',
      'GET /api/c/:chapter/home',
      'GET /api/c/:chapter/sessions',
      'GET /api/c/:chapter/sessions/working',
      'GET /api/c/:chapter/sessions/week',
      'PUT /api/c/:chapter/sessions/goal',
      'POST /api/c/:chapter/sessions',
      'POST /api/c/:chapter/sessions/:id/pause',
      'POST /api/c/:chapter/sessions/:id/resume',
      'POST /api/c/:chapter/sessions/:id/end',
      'POST /api/demo/c/:chapter/session-minutes-pass',
      'GET /api/c/:chapter/xp',
      'GET /api/c/:chapter/progress',
      'PUT /api/c/:chapter/people/:id/xp-corrections/:correction',
      'GET /api/c/:chapter/rank',
      'PUT /api/c/:chapter/rank/choice',
      'POST /api/c/:chapter/rank/seasons',
      'POST /api/c/:chapter/rank/seasons/:id/end',
      'GET /api/c/:chapter/perks',
      'POST /api/c/:chapter/perks',
      'PUT /api/c/:chapter/perks/:id/request',
      'POST /api/c/:chapter/perk-requests/:id/confirm',
      'GET /api/c/:chapter/goals',
      'POST /api/c/:chapter/goals',
      'PATCH /api/c/:chapter/goals/:id',
      'DELETE /api/c/:chapter/goals/:id',
      'POST /api/c/:chapter/goals/:id/tasks',
      'DELETE /api/c/:chapter/goals/:id/tasks/:task',
      'GET /api/c/:chapter/one-on-ones',
      'POST /api/c/:chapter/one-on-ones',
      'GET /api/c/:chapter/one-on-ones/:id',
      'PATCH /api/c/:chapter/one-on-ones/:id',
      'POST /api/c/:chapter/one-on-ones/:id/action-items',
      'DELETE /api/c/:chapter/one-on-ones/:id/action-items/:itemId',
      'POST /api/c/:chapter/one-on-ones/:id/action-items/:itemId/task',
      'GET /api/c/:chapter/opportunities',
      'POST /api/c/:chapter/opportunities',
      'PUT /api/c/:chapter/opportunities/:id/save',
      'GET /api/c/:chapter/feedback',
      'POST /api/c/:chapter/feedback',
      'GET /api/c/:chapter/feedback/inbox',
      'PATCH /api/c/:chapter/feedback/:id',
      'POST /api/c/:chapter/feedback/:id/pass',
      'GET /api/c/:chapter/health',
      'GET /api/c/:chapter/health/export',
      'GET /api/c/:chapter/imports',
      'POST /api/c/:chapter/imports/members/preview',
      'POST /api/c/:chapter/imports/members',
      'POST /api/c/:chapter/imports/events',
      'GET /api/c/:chapter/partners',
      'POST /api/c/:chapter/partners',
      'POST /api/c/:chapter/partners/import',
      'GET /api/c/:chapter/partners/:id',
      'PATCH /api/c/:chapter/partners/:id',
      'POST /api/c/:chapter/partners/:id/contacts',
      'DELETE /api/c/:chapter/partners/:id/contacts/:contactId',
      'POST /api/c/:chapter/partners/:id/contact-logs',
      'GET /api/c/:chapter/tasks/:id/links',
      'POST /api/c/:chapter/tasks/:id/links',
      'GET /api/c/:chapter/playbooks/:id/links',
      'POST /api/c/:chapter/playbooks/:id/links',
      'GET /api/c/:chapter/events/:id/links',
      'POST /api/c/:chapter/events/:id/links',
      'PATCH /api/c/:chapter/links/:id',
      'DELETE /api/c/:chapter/links/:id',
      'GET /api/c/:chapter/me/export',
      'DELETE /api/c/:chapter/me',
      'GET /api/c/:chapter/export',
      'GET /api/c/:chapter/releases',
      'GET /api/c/:chapter/releases/preference',
      'PUT /api/c/:chapter/releases/preference',
      'GET /api/c/:chapter/releases/:version/preview',
      'POST /api/c/:chapter/releases/:version/send',
      'GET /api/c/:chapter/search',
      'POST /api/c/:chapter/connector/consent',
      'POST /api/invitation',
      'POST /api/operator/chapters',
      'GET /api/demo/chapters/:slug/roster',
      'POST /mcp',
    ]),
  );
  // What answers any way of asking is asked in each: to read, and in the four ways to change.
  for (const way of everyWay) {
    expect(listed.map(([route]) => route)).toEqual(
      expect.arrayContaining([`${way} /mcp`, `${way} /api/c/:chapter/*`, `${way} /oauth/*`]),
    );
  }
  expect(tools.map(({ name }) => name)).toEqual(
    expect.arrayContaining([
      'who_am_i',
      'list_my_tasks',
      'list_open_tasks',
      'get_task',
      'find_playbook',
      'list_upcoming_events',
      'claim_task',
      'comment_on_task',
      'submit_task',
    ]),
  );
});

describe('Alpha’s lead, at Beta’s address, is answered as at an address of no chapter, and no store is reached', () => {
  it.each(ofAChapter)('%s', async (route, { method, path }) => {
    const body = taken[route]?.();
    const [refused, nowhere] = [
      await asked(lead, method, addressOf(path, beta.slug), body),
      await asked(lead, method, addressOf(path, 'gamma'), body),
    ];

    expect([refused.status, nowhere.status]).toEqual([404, 404]);
    // Nothing tells the two apart: not the words, and not what the answer is sent with.
    expect(await refused.text()).toBe(await nowhere.text());
    expect([...refused.headers]).toEqual([...nowhere.headers]);
    expect(reached()).toEqual([]);
  });
});

describe('Alpha’s lead, at Alpha’s address, is refused a record of Beta’s as one that is nowhere, and no store but Alpha’s is reached', () => {
  const namingARecord = ofAChapter.filter(([, { path }]) => /\/:(?!chapter)/.test(path));
  /** A record of each kind that no chapter has, in the form of Beta's own. */
  const ofNobody = () =>
    Object.fromEntries(
      Object.entries(ofBeta).map(([kind, record]) => [
        kind,
        record.includes(beta.slug) ? record.replace(beta.slug, 'gamma') : crypto.randomUUID(),
      ]),
    );

  it.each(namingARecord)('%s', async (route, { method, path }) => {
    const body = taken[route]?.();
    const refused = await asked(lead, method, addressOf(path, alpha.slug), body);
    const nowhere = addressOf(path, alpha.slug, undefined, ofNobody());
    const nothing = await asked(lead, method, nowhere, body);

    // 400 is how a route refuses words it cannot use, before it has looked for any record.
    expect(refused.status, 'The words were refused, not the record: give `taken` a body').not.toBe(
      400,
    );
    expect(Math.floor(refused.status / 100), `answered ${refused.status}`).toBe(4);
    const said = await refused.text();
    expect([refused.status, said]).toEqual([nothing.status, await nothing.text()]);
    expect(said).not.toMatch(wordsOfBeta());
    expect(reached().filter((chapterId) => chapterId !== alpha.id)).toEqual([]);
  });
});

describe('Alpha’s lead, at every address that is no chapter’s, with Beta’s short name and then its id in every name’s place, is answered as for a chapter that is nowhere, and told nothing of Beta’s', () => {
  /**
   * The one exception to "nothing of Beta's" (docs/ARCHITECTURE.md, section 4), by name: the demo
   * routes that name the demo people, Beta's among them, to whoever may open the demo door. Any
   * other demo route, and any that a later story adds, is read like every other address.
   */
  const nameTheDemoPeople = [
    // The people a visitor may go in as, for the demo page.
    'GET /api/demo/people',
    // What the outbox holds for demo addresses: the demo inbox, with the guest's invitation in it.
    'GET /api/demo/inbox',
  ];
  /** Beta named in every place a route could read a chapter from: the address, beside it, and the body. */
  const naming = (named: string) => ({ chapter: named, chapterId: named, slug: named, id: named });

  /** The route asked as Alpha's lead, freshly signed in, with one name in every place a chapter could be read from. */
  async function askedFor(
    named: string,
    { route, method, path }: (typeof elsewhere)[number][1] & { route: string },
  ) {
    const beside = new URLSearchParams(naming(named)).toString();
    const address = `${addressOf(path, undefined, named)}?${beside}`;
    const words = { ...naming(named), ...(taken[route]?.() as object | undefined) };
    const answered = await asked(await signedInAs('alpha.lead'), method, address, words);
    return { address, answered, said: await answered.text() };
  }

  it.each(elsewhere)('%s', async (route, asking) => {
    // Beta by its short name and by its id, each beside a name and an id that no chapter has.
    for (const [ofBetas, ofNobodys] of [
      [beta.slug, 'gamma'],
      [beta.id, 'demo-gamma'],
    ] as const) {
      const { address, answered, said } = await askedFor(ofBetas, { route, ...asking });
      const nowhere = await askedFor(ofNobodys, { route, ...asking });

      // An answer the Worker did not mean, such as a store's door refusing to open, is a fault too.
      expect(answered.status, address).toBeLessThan(500);
      // 400 is how a route refuses words it cannot use, before it has read any of them: no proof
      // that it tells nothing of Beta.
      expect(answered.status, `${address}: the words were refused. Give \`taken\` a body`).not.toBe(
        400,
      );
      expect(reached(), address).not.toContain(beta.id);
      // Everything refuses, or answers with nothing that is Beta's, but the routes named above.
      if (!nameTheDemoPeople.includes(route)) expect(said, address).not.toMatch(wordsOfBeta());
      // And nothing tells Beta from a chapter that is nowhere: not a count, not a yes or a no.
      expect([answered.status, said, [...answered.headers]], address).toEqual([
        nowhere.answered.status,
        nowhere.said,
        [...nowhere.answered.headers],
      ]);
    }
  });
});

// The suite asks every tool. A resource or a prompt would be a second and a third thing a client
// can ask the connector for: the day it offers one, this fails, and the suite learns to ask it.
it.each([
  ['resources/list', 'resources'],
  ['resources/templates/list', 'resourceTemplates'],
  ['prompts/list', 'prompts'],
])(
  'finds the connector offering nothing by %s: tools are all a client can ask it for',
  async (list, things) => {
    const { result, error } = await connectorAnswers(
      { userId: alphasLead, chapterId: alpha.id, scopes: [...connectorScopes] },
      list,
    );

    // Today the connector does not know the question; a list with nothing in it would do as well.
    expect([error?.code, result?.[things] ?? []]).toEqual([result ? undefined : -32601, []]);
  },
);

describe('Alpha’s lead, through the connector', () => {
  it.each(tools)(
    '$name, with an approval that names Beta, is refused, and no store is reached',
    async (tool) => {
      const approval = { userId: alphasLead, chapterId: beta.id, scopes: [...connectorScopes] };
      const said = await connectorSays(approval, 'tools/call', forBeta(tool));

      expect(said).toMatchObject({ isError: true });
      expect(JSON.stringify(said)).not.toMatch(wordsOfBeta());
      expect(reached()).toEqual([]);
    },
  );

  it.each(tools)(
    '$name, asked for Beta in every word it takes, says nothing of Beta, and no store but Alpha’s is reached',
    async (tool) => {
      const approval = { userId: alphasLead, chapterId: alpha.id, scopes: [...connectorScopes] };
      const said = await connectorSays(approval, 'tools/call', forBeta(tool));

      expect(JSON.stringify(said)).not.toMatch(wordsOfBeta());
      expect(reached().filter((chapterId) => chapterId !== alpha.id)).toEqual([]);
    },
  );

  it('get_task refuses Beta’s published and draft task IDs, reaching only Alpha’s store', async () => {
    const approval = { userId: alphasLead, chapterId: alpha.id, scopes: [...connectorScopes] };
    for (const taskId of ['demo-beta-task-1', ofBeta.tasks]) {
      const said = await connectorSays(approval, 'tools/call', {
        name: 'get_task',
        arguments: { taskId, chapter: beta.slug, chapterId: beta.id },
      });
      expect(said).toMatchObject({ isError: true });
      expect(JSON.stringify(said)).not.toMatch(wordsOfBeta());
    }
    expect(reached().filter((chapterId) => chapterId !== alpha.id)).toEqual([]);
  });

  it('write tools refuse Beta’s task IDs in both preview and confirmed modes, reaching only Alpha’s store', async () => {
    const approval = { userId: alphasLead, chapterId: alpha.id, scopes: [...connectorScopes] };
    for (const taskId of ['demo-beta-task-1', ofBeta.tasks]) {
      for (const confirmed of [false, true]) {
        for (const call of [
          {
            name: 'claim_task',
            arguments: { taskId, confirmed, chapter: beta.slug, chapterId: beta.id },
          },
          {
            name: 'comment_on_task',
            arguments: {
              taskId,
              body: 'Cross-chapter probe',
              confirmed,
              chapter: beta.slug,
              chapterId: beta.id,
            },
          },
          {
            name: 'submit_task',
            arguments: {
              taskId,
              note: 'Cross-chapter probe',
              links: ['https://example.com/probe'],
              confirmed,
              chapter: beta.slug,
              chapterId: beta.id,
            },
          },
        ]) {
          const said = await connectorSays(approval, 'tools/call', call);
          expect(said, `${call.name} confirmed=${String(confirmed)}`).toMatchObject({
            isError: true,
          });
          expect(JSON.stringify(said)).not.toMatch(wordsOfBeta());
        }
      }
    }
    expect(reached().filter((chapterId) => chapterId !== alpha.id)).toEqual([]);
  });
});

it('is refused at Beta’s address with a session that an email link started, as with any other', async () => {
  const email = alpha.people[0]?.email ?? '';
  const asking = { method: 'POST', headers: { Origin: origin, ...json } };
  await ask('/api/sign-in/links', { ...asking, body: JSON.stringify({ email }) });
  const outbox = await ask(`/api/demo/outbox?to=${email}`, { headers: seedToken });
  const [sent] = await outbox.json<{ link: string }[]>();
  const token = sent?.link.split('#')[1];
  const opened = await ask('/api/sign-in', { ...asking, body: JSON.stringify({ token }) });
  const [cookie = ''] = opened.headers.getSetCookie();
  const byLink = { Origin: origin, Cookie: cookie.split(';', 1).join() };

  const [own, betas] = [
    await asked(byLink, 'GET', '/api/c/alpha/me'),
    await asked(byLink, 'GET', '/api/c/beta/me'),
  ];

  expect([own.status, betas.status]).toEqual([200, 404]);
  expect(reached()).toEqual([alpha.id]);
});

describe('Story 12.4 exports: cross-chapter refusal, lead-only chapter export, and zero private-data leakage', () => {
  it('refuses non-leads on chapter export (403), refuses cross-chapter export/delete (404), and leaks zero private data', async () => {
    const [alphaLead, alphaMember1, alphaMember2] = await Promise.all([
      signedInAs('alpha.lead'),
      signedInAs('alpha.member1'),
      signedInAs('alpha.member2'),
    ]);

    // Cross-chapter refusals return 404 and never reach Beta's store.
    for (const [method, path] of [
      ['GET', '/api/c/beta/me/export'],
      ['DELETE', '/api/c/beta/me'],
      ['GET', '/api/c/beta/export'],
    ] as const) {
      const res = await asked(alphaLead, method, path);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(await res.text()).not.toMatch(wordsOfBeta());
    }
    expect(reached()).toEqual([]);

    // Non-lead receives 403 on chapter export.
    const forbidden = await asked(alphaMember1, 'GET', '/api/c/alpha/export');
    expect(forbidden.status).toBe(403);

    // Seed private data for member2 (focus session, private goal, 1:1) inside Alpha.
    expect(
      (
        await asked(alphaMember2, 'POST', '/api/c/alpha/sessions', {
          id: crypto.randomUUID(),
          label: 'ISO_PRIVATE_FOCUS_MEMBER2',
          taskId: null,
          minutes: 25,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await asked(alphaMember2, 'POST', '/api/c/alpha/goals', {
          id: crypto.randomUUID(),
          title: 'ISO_PRIVATE_GOAL_MEMBER2',
          note: 'Do not leak',
          sharedWithLeads: false,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await asked(alphaMember2, 'POST', '/api/c/alpha/one-on-ones', {
          id: crypto.randomUUID(),
          partnerId: 'member-demo-alpha.lead',
          date: '2037-06-01',
          agenda: 'ISO_PRIVATE_1ON1_MEMBER2',
        })
      ).status,
    ).toBe(200);

    // Member1's personal export never sees member2's private data or Beta data.
    const member1Export = await asked(alphaMember1, 'GET', '/api/c/alpha/me/export');
    expect(member1Export.status).toBe(200);
    const member1Text = await member1Export.text();
    expect(member1Text).not.toContain('ISO_PRIVATE_FOCUS_MEMBER2');
    expect(member1Text).not.toContain('ISO_PRIVATE_GOAL_MEMBER2');
    expect(member1Text).not.toContain('ISO_PRIVATE_1ON1_MEMBER2');
    expect(member1Text).not.toContain('alpha.member2@nucleate.test');
    expect(member1Text).not.toMatch(wordsOfBeta());

    // Lead's chapter export never sees focus sessions, private goals, 1:1s, member emails, or Beta data.
    const chapterExport = await asked(alphaLead, 'GET', '/api/c/alpha/export');
    expect(chapterExport.status).toBe(200);
    const chapterText = await chapterExport.text();
    expect(chapterText).not.toContain('ISO_PRIVATE_FOCUS_MEMBER2');
    expect(chapterText).not.toContain('ISO_PRIVATE_GOAL_MEMBER2');
    expect(chapterText).not.toContain('ISO_PRIVATE_1ON1_MEMBER2');
    expect(chapterText).not.toContain('alpha.member2@nucleate.test');
    expect(chapterText).not.toContain('alpha.lead@nucleate.test');
    expect(chapterText).not.toMatch(wordsOfBeta());
    expect(reached().filter((chapterId) => chapterId !== alpha.id)).toEqual([]);
  });
});

it('would see a change: the picture of Beta holds every table of a chapter’s store, and differs once Beta’s own lead changes a setting', async () => {
  const tables = Object.values(storeSchema).filter((table) => isTable(table));
  expect(Object.keys(before.store)).toEqual(expect.arrayContaining(tables.map(getTableName)));
  // And of the directory, what is Beta's and its people's: who they are, where they are signed
  // in, what they approved for the connector, and the emails that wait for them and their guest.
  expect(before.directory).toMatchObject({
    chapters: [{ id: beta.id }],
    memberships: beta.people.map(() => ({ chapter_id: beta.id })),
    invitations: [{ email: guest }],
    users: beta.people.map(() => ({})),
    sessions: [{ user_id: 'demo-beta.lead' }, { user_id: 'demo-beta.member1' }],
    approvals: [{ key: expect.stringMatching(/^grant:demo-beta\.member1:/) as string }],
    mailReceipts: [
      {
        id: ofBeta.notifications,
        chapter_id: beta.id,
        user_id: 'demo-beta.member1',
        kind: 'mention',
      },
    ],
    outbox: [{ to: 'beta.member1@nucleate.test', id: ofBeta.notifications }, { to: guest }],
  });

  const betasLead = await signedInAs('beta.lead');
  const changed = await ask('/api/c/beta/settings', {
    method: 'PATCH',
    headers: { ...betasLead, ...json },
    body: JSON.stringify({ accent: 'purple' }),
  });
  expect(changed.status).toBe(200);
  const after = await allOfBeta();
  expect(after.store.settings).not.toEqual(before.store.settings);
  expect(after.store.audit_log).not.toEqual(before.store.audit_log);
  // From here on this is how Beta is: the comparison after each test holds it to that.
  before = after;
});

it('refuses non-lead release preview and send with 403 and keeps Beta isolated', async () => {
  for (const person of ['alpha.member1', 'alpha.coordinator'] as const) {
    const actor = await signedInAs(person);
    const preview = await asked(actor, 'GET', '/api/c/alpha/releases/1.3.0/preview');
    const send = await asked(actor, 'POST', '/api/c/alpha/releases/1.3.0/send', {
      previewed: true,
    });
    expect([preview.status, send.status], person).toEqual([403, 403]);
  }
  const crossPreview = await asked(lead, 'GET', '/api/c/beta/releases/1.3.0/preview');
  const crossSend = await asked(lead, 'POST', '/api/c/beta/releases/1.3.0/send', {
    previewed: true,
  });
  expect([crossPreview.status, crossSend.status]).toEqual([404, 404]);
  expect(reached().filter((chapterId) => chapterId !== alpha.id)).toEqual([]);
});

it('keeps chapter search isolated from Beta and excludes private 1:1s, goals, focus sessions, partners, feedback and emails', async () => {
  const cross = await asked(lead, 'GET', '/api/c/beta/search?q=Beta');
  expect(cross.status).toBe(404);
  expect(await cross.text()).not.toMatch(wordsOfBeta());
  expect(reached()).toEqual([]);

  // Seed standalone private records in Alpha so this test does not depend on earlier tests.
  const alphaMember3 = await signedInAs('alpha.member3');
  const focusId = crypto.randomUUID();
  expect(
    (
      await asked(alphaMember3, 'POST', '/api/c/alpha/sessions', {
        id: focusId,
        label: 'SEARCH_ISO_PRIVATE_FOCUS',
        taskId: null,
        minutes: 25,
      })
    ).status,
  ).toBe(201);
  expect(
    (await asked(alphaMember3, 'POST', `/api/c/alpha/sessions/${focusId}/end`, {})).status,
  ).toBe(200);
  expect(
    (
      await asked(alphaMember3, 'POST', '/api/c/alpha/goals', {
        id: crypto.randomUUID(),
        title: 'SEARCH_ISO_PRIVATE_GOAL',
        note: 'Private',
        sharedWithLeads: false,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await asked(alphaMember3, 'POST', '/api/c/alpha/one-on-ones', {
        id: crypto.randomUUID(),
        partnerId: 'member-demo-alpha.lead',
        date: '2037-06-05',
        agenda: 'SEARCH_ISO_PRIVATE_1ON1',
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await asked(lead, 'POST', '/api/c/alpha/partners', {
        requestId: crypto.randomUUID(),
        name: 'SEARCH_ISO_PRIVATE_PARTNER',
        ask: 'Sponsor',
        ownerId: 'member-demo-alpha.lead',
        stage: 'lead',
        contacts: [],
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await asked(alphaMember3, 'POST', '/api/c/alpha/feedback', {
        clientId: crypto.randomUUID(),
        kind: 'idea',
        body: 'SEARCH_ISO_PRIVATE_FEEDBACK',
        page: '/alpha/home',
        appVersion: '0.1.0',
        shareNameWithMaintainers: false,
      })
    ).status,
  ).toBe(200);

  for (const probe of [
    'Beta',
    'Birk',
    'Spring open house',
    'SEARCH_ISO_PRIVATE_FOCUS',
    'SEARCH_ISO_PRIVATE_GOAL',
    'SEARCH_ISO_PRIVATE_1ON1',
    'SEARCH_ISO_PRIVATE_PARTNER',
    'SEARCH_ISO_PRIVATE_FEEDBACK',
    'alpha.member2@nucleate.test',
  ]) {
    const res = await asked(lead, 'GET', `/api/c/alpha/search?q=${encodeURIComponent(probe)}`);
    expect(res.status, probe).toBe(200);
    const body = await res.text();
    expect(body, probe).not.toMatch(wordsOfBeta());
    expect(body, probe).not.toContain('SEARCH_ISO_PRIVATE_');
    expect(body, probe).not.toContain('alpha.member2@nucleate.test');
    const parsed = JSON.parse(body) as {
      tasks: unknown[];
      playbooks: unknown[];
      events: unknown[];
      people: unknown[];
    };
    expect(
      [parsed.tasks, parsed.playbooks, parsed.events, parsed.people].flat(),
      `No matches for ${probe}`,
    ).toEqual([]);
  }
  expect(reached().filter((chapterId) => chapterId !== alpha.id)).toEqual([]);
});
