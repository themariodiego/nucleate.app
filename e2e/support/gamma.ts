import {
  meSchema,
  outboxSchema,
  taskSchema,
  tasksSchema,
  type NewTask,
  type Role,
} from '@nucleate/shared';
import { expect, type Cookie, type Page } from '@playwright/test';
import { freshMark } from '../../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../../scripts/lib/local-settings.mjs';
import { test } from './evidence';

// A spec that writes tasks does it in a chapter of its own, started as `pnpm chapter:create` starts
// one: a reset of the demo data, which another spec asks for while this one runs, takes Alpha's
// tasks back to the three every chapter starts with. Its people join by their own invitation, read
// from the local app's outbox, and say their name as their first screen would.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
/** What a request of the app's own page carries. */
export const ownPage = () => ({ Origin: test.info().project.use.baseURL ?? '' });
/** Gamma's people, by the name each says on their first screen. */
export const names = { greta: 'Greta Example', carl: 'Carl Example', nora: 'Nora Example' };
export type Who = keyof typeof names;
const noProfile = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };
/** The chapter's clock: Gamma is on Copenhagen's. */
export const copenhagen = 'Europe/Copenhagen';
/** The playbook every chapter starts with. */
export const welcomePlaybook = 'Welcome to your chapter workspace';
/** The three example tasks every chapter starts with, on its board from the start. */
export const startingTasks = [
  'Write a welcome post for new members',
  'Plan the first chapter meetup',
  'List three partners to contact',
];

/** A task as a test writes it without the page: what is not said is left empty. */
export const written = (task: Partial<NewTask> & Pick<NewTask, 'title' | 'state'>): NewTask => ({
  why: '',
  done: '',
  teamId: null,
  size: 'medium',
  due: null,
  playbookId: null,
  ...task,
});

/**
 * Starts Gamma, at home in Denmark unless another country is named, on Copenhagen's clock, with
 * Greta, its lead, and whoever else is named, each in their role, and a team, Events. The page is
 * signed in as Greta; `signInAs` puts it in the shoes of any of them.
 */
export async function gammaWith(
  page: Page,
  others: Partial<Record<Who, Role>> = {},
  country = 'DK',
) {
  const mark = freshMark();
  const slug = `gamma-${mark}`;
  const at = `/api/c/${slug}`;
  const email = (who: string) => `${who}.${mark}@nucleate.test`;
  const send = async (method: string, path: string, data?: unknown, status = 200) => {
    const sent = await page.request.fetch(path, { method, headers: ownPage(), data });
    expect(sent.status(), `${method} ${path}`).toBe(status);
    return sent;
  };
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: 'Gamma', slug, country, lead: email('greta') },
  });
  expect(started.status()).toBe(201);
  const signedIn = new Map<string, Cookie[]>();
  const join = async (who: string, name: string) => {
    await page.context().clearCookies();
    const outbox = await page.request.get(`/api/demo/outbox?to=${email(who)}`, {
      headers: bearer(SEED_TOKEN),
    });
    const token = outboxSchema.parse(await outbox.json())[0]?.link.split('#')[1];
    await send('POST', '/api/invitation', { token });
    await send('PUT', `${at}/me`, { ...noProfile, name });
    signedIn.set(who, await page.context().cookies());
  };
  const signInAs = async (who: string) => {
    await page.context().clearCookies();
    await page.context().addCookies(signedIn.get(who) ?? []);
  };
  await join('greta', names.greta);
  const people = Object.entries(others).map(([who, role]) => ({ email: email(who), role }));
  if (people.length > 0) await send('POST', `${at}/invitations`, { people }, 201);
  for (const who of Object.keys(others) as Who[]) await join(who, names[who]);
  await signInAs('greta');
  await send('PATCH', `${at}/settings`, { timeZone: copenhagen });
  await send('POST', `${at}/teams`, { name: 'Events', purpose: 'Plans the chapter’s meetups.' });
  const kept = async () => tasksSchema.parse(await (await send('GET', `${at}/tasks`)).json());
  return {
    slug,
    at,
    /** The address one of Gamma's people signs in with. */
    email: (who: Who) => email(who),
    signInAs,
    send,
    /**
     * More members, each by the name they say on their first screen, invited by Greta and joined
     * as Gamma's own people are: `signInAs(name)` puts the page in their shoes. Answers each one's
     * id in Gamma, by name. The page is left as Greta.
     */
    joined: async (...people: string[]) => {
      const key = (name: string) => name.toLowerCase().replace(/\W+/g, '-');
      const ids: Record<string, string> = {};
      if (people.length === 0) return ids;
      const invited = people.map((name) => ({ email: email(key(name)), role: 'member' }));
      await send('POST', `${at}/invitations`, { people: invited }, 201);
      for (const name of people) {
        await join(key(name), name);
        ids[name] = meSchema.parse(await (await send('GET', `${at}/me`)).json()).member.id;
        signedIn.set(name, signedIn.get(key(name)) ?? []);
      }
      await signInAs('greta');
      return ids;
    },
    /** The chapter's tasks, as whoever is signed in is told them. */
    kept,
    /** Writes a task as whoever is signed in, as their page would, and answers it. */
    task: async (task: Parameters<typeof written>[0]) =>
      taskSchema.parse(await (await send('POST', `${at}/tasks`, written(task), 201)).json()),
  };
}
