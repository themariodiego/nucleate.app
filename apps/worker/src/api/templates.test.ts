import { tasksSchema, templateSchema, type NewTemplate } from '@nucleate/shared';
import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import worker from '../index';

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

/** Asks as a page of the app does. */
const ask = (path: string, { headers, ...init }: Asked = {}) =>
  worker.fetch(
    new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } }),
    env,
  );
const cookieOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';

// The demo data's ids, which every reset gives again.
const [events, welcome] = ['demo-alpha-team-1', 'demo-playbook-1'];
/** The templates every chapter starts with (story 3.8), by title, in the order they are offered. */
const startingTemplates = [
  'Book a venue for an event',
  'Write the post for an event',
  'Thank a speaker',
];
const catering: NewTemplate = {
  title: 'Order catering for an event',
  why: 'People stay and talk when there is something to eat.',
  done: 'Food and drink for the expected number are ordered and confirmed for the day.',
  size: 'large',
  teamId: events,
  playbookId: welcome,
};

/** A browser signed in through the demo door, and what it asks of the templates of a chapter. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}`;
  return {
    /** The templates this person is told with the tasks. */
    templates: async () =>
      tasksSchema.parse(await (await ask(`${at}/tasks`, { headers })).json()).templates,
    save: (template: Partial<NewTemplate> | Record<string, unknown> = {}) =>
      ask(`${at}/templates`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...catering, ...template }),
      }),
    delete: (id: string) => ask(`${at}/templates/${id}`, { method: 'DELETE', headers }),
  };
}
const kept = async (answer: Response) => templateSchema.parse(await answer.json());

/** What Alpha's store keeps of its templates, read from its own table. */
const rows = () =>
  runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
    storage.sql
      .exec<Record<string, string | number | null>>('SELECT * FROM templates ORDER BY rowid')
      .toArray(),
  );

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('tells whoever may publish the three templates a chapter starts with, each a clear task’s words, and tells a member none', async () => {
  for (const person of ['alpha.lead', 'alpha.coordinator']) {
    const templates = await (await signedIn(person)).templates();
    expect(templates.map(({ title }) => title)).toEqual(startingTemplates);
    for (const template of templates) {
      expect(template, template.title).toMatchObject({ teamId: null, playbookId: null });
      expect([template.why, template.done].every((words) => words.length > 20)).toBe(true);
      expect(['small', 'medium', 'large']).toContain(template.size);
      // A template is a task's words, and nothing of a task: no state, no due date, no holder.
      expect(Object.keys(template).sort()).toEqual(
        ['done', 'id', 'playbookId', 'size', 'teamId', 'title', 'why'].sort(),
      );
    }
  }
  expect(await (await signedIn('alpha.member1')).templates()).toEqual([]);
  // Under ids that every reset gives again, saved by nobody.
  expect((await rows()).map(({ id, created_by }) => [id, created_by])).toEqual([
    ['demo-template-1', null],
    ['demo-template-2', null],
    ['demo-template-3', null],
  ]);
});

it('lets a lead and a coordinator keep a task’s words as a template, with its team and playbook, and lists it after the three', async () => {
  const [asta, aksel] = [await signedIn('alpha.lead'), await signedIn('alpha.coordinator')];

  const saved = await asta.save();
  expect(saved.status).toBe(201);
  const template = await kept(saved);
  expect(template).toEqual({ id: template.id, ...catering });
  const second = await aksel.save({ title: 'Print the badges for an event', size: 'small' });
  expect(second.status).toBe(201);

  expect((await aksel.templates()).map(({ title }) => title)).toEqual([
    ...startingTemplates,
    catering.title,
    'Print the badges for an event',
  ]);
  expect((await rows()).slice(3).map(({ created_by }) => created_by)).toEqual([
    'member-demo-alpha.lead',
    'member-demo-alpha.coordinator',
  ]);
});

it('lets a member neither save nor delete a template, 403 before anything is looked at, also one who coordinates a team (answer A34)', async () => {
  // Agnes, a member, is the team coordinator of Partnerships, by the demo data.
  const [alma, agnes] = [await signedIn('alpha.member1'), await signedIn('alpha.member3')];
  const before = await rows();

  for (const member of [alma, agnes]) {
    expect((await member.save()).status).toBe(403);
    expect((await member.save({ teamId: 'demo-alpha-team-2' })).status).toBe(403);
    expect((await member.delete('demo-template-1')).status).toBe(403);
    // Nothing of a template that is not there either: the role is asked first.
    expect((await member.delete(crypto.randomUUID())).status).toBe(403);
  }
  expect(await rows()).toEqual(before);
});

it('keeps one template of each title: a second is refused with 409 and nothing is kept, and a title is the words trimmed', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.save()).status).toBe(201);
  const before = await rows();

  const again = await asta.save({ why: 'Other words.' });
  expect(again.status).toBe(409);
  expect(await again.json()).toEqual({ refused: 'templateExists' });
  const spaced = await asta.save({ title: `  ${catering.title}  ` });
  expect(spaced.status).toBe(409);
  // One the chapter starts with is a title too.
  expect((await asta.save({ title: 'Thank a speaker' })).status).toBe(409);
  expect(await rows()).toEqual(before);
});

it('refuses words that are no template with 400, and a team or a playbook that is none of this chapter’s with 409, before anything is kept', async () => {
  const asta = await signedIn('alpha.lead');
  const before = await rows();

  for (const wrong of [
    { title: '' },
    { title: '   ' },
    { title: 'a'.repeat(81) },
    { size: 'huge' },
    { why: 'w'.repeat(601) },
    { teamId: 7 },
  ]) {
    expect((await asta.save(wrong)).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await ask('/api/c/alpha/templates', { method: 'POST', headers: {} })).status).toBe(401);
  // Beta's team and a playbook of nobody's are none of Alpha's.
  const otherTeam = await asta.save({ teamId: 'demo-beta-team-1' });
  expect([otherTeam.status, await otherTeam.json()]).toEqual([409, { refused: 'noTeam' }]);
  const noPlaybook = await asta.save({ playbookId: crypto.randomUUID() });
  expect([noPlaybook.status, await noPlaybook.json()]).toEqual([409, { refused: 'noPlaybook' }]);
  expect(await rows()).toEqual(before);
  // A state, a due date or a holder sent along is not a template's and is left out, not refused.
  const saved = await asta.save({ state: 'open', due: '2027-03-12', holder: 'somebody' });
  expect(saved.status).toBe(201);
  const template = await kept(saved);
  expect(template).toEqual({ id: template.id, ...catering });
});

it('lets a lead or coordinator delete a template, one they started with too: 204, gone from the list, and 404 the second time', async () => {
  const [asta, aksel] = [await signedIn('alpha.lead'), await signedIn('alpha.coordinator')];
  const saved = await kept(await asta.save());

  expect((await aksel.delete(saved.id)).status).toBe(204);
  expect((await asta.delete('demo-template-3')).status).toBe(204);
  expect((await asta.templates()).map(({ title }) => title)).toEqual(startingTemplates.slice(0, 2));
  expect((await asta.delete(saved.id)).status).toBe(404);
  expect((await asta.delete('demo-template-3')).status).toBe(404);
  expect((await asta.delete(crypto.randomUUID())).status).toBe(404);
  // An id of no shape of this chapter's is refused before any store is asked.
  expect(
    (await ask(`/api/c/alpha/templates/${'x'.repeat(65)}`, { method: 'DELETE', headers: {} }))
      .status,
  ).toBe(401);
  // A chapter may be left with none: whoever may publish saves the next.
  expect((await asta.delete('demo-template-1')).status).toBe(204);
  expect((await asta.delete('demo-template-2')).status).toBe(204);
  expect(await asta.templates()).toEqual([]);
  expect(await rows()).toEqual([]);
});

it('loads the demo data again over templates that a lead saved or deleted: the three stand again, under the same ids', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.save()).status).toBe(201);
  expect((await asta.delete('demo-template-2')).status).toBe(204);

  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);

  expect((await asta.templates()).map(({ id, title }) => [id, title])).toEqual(
    startingTemplates.map((title, at) => [`demo-template-${at + 1}`, title]),
  );
});
