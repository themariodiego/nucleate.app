import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { expect, it } from 'vitest';
import migrations from '../../migrations/chapter/migrations';

function installThrough(storage: DurableObjectStorage, last: number) {
  const entries = migrations.journal.entries.filter((entry) => entry.idx <= last);
  return migrate(drizzle(storage), { ...migrations, journal: { entries } });
}

it.each([21, 22])(
  'keeps installed chapter data from migration %i through playbook authoring',
  async (last) => {
    const chapter = env.CHAPTER.getByName(crypto.randomUUID());
    await runInDurableObject(chapter, async (_, { storage }) => {
      await storage.deleteAll();
      await installThrough(storage, 21);
      const { sql } = storage;
      sql.exec(`INSERT INTO members(id,user_id,name,role,created_at) VALUES
      ('reader','reader','Alma Example','member',1),('lead','lead','Asta Example','lead',1)`);
      sql.exec(
        "INSERT INTO playbooks(id,title,body,created_at) VALUES ('guide','Welcome','Original',1)",
      );
      sql.exec(`INSERT INTO onboarding_steps(id,position,title,created_at) VALUES
      ('profile',0,'Complete your profile',1),('read',1,'Read the welcome guide',1)`);
      if (last === 22) {
        await installThrough(storage, 22);
        sql.exec(
          "INSERT INTO onboarding_progress(member_id,step_id,created_at) VALUES ('reader','read',3)",
        );
        sql.exec(
          "INSERT INTO xp_ledger(id,member_id,kind,amount,created_at) VALUES ('original','reader','onboarding',30,3)",
        );
      }
    });
    await evictDurableObject(chapter);

    expect(await chapter.onboardingFor('reader')).toMatchObject([
      { kind: 'profile', done: true },
      { kind: 'welcome', playbookId: 'guide', done: last === 22 },
    ]);
    expect(await chapter.guideVersions('reader', 'guide')).toBe('forbidden');
    const content = { title: 'Welcome', category: 'Chapter', purpose: 'Begin', body: 'Edited' };
    const now = new Date('2026-12-01T04:30:00Z');
    expect(await chapter.publishGuide('lead', 'guide', { base: 1, content }, now)).toBe('saved');
    expect(await chapter.guideVersions('lead', 'guide')).toMatchObject([
      { version: 1, body: 'Original', publication: null },
      { version: 2, body: 'Edited', publication: { by: 'lead' } },
    ]);
    for (const user of ['reader', 'lead']) {
      await Promise.all([chapter.readPlaybook(user, 'guide'), chapter.readPlaybook(user, 'guide')]);
    }
    await evictDurableObject(chapter);
    expect(await chapter.feedFor('reader')).toMatchObject({
      xp: 30,
      mine: [{ kind: 'onboarding', ...(last === 22 ? { id: 'original' } : {}) }],
    });
    expect(await chapter.feedFor('lead')).toMatchObject({ xp: 30, mine: [{ kind: 'onboarding' }] });
    if (last === 22) {
      const read = await runInDurableObject(chapter, (_, { storage: { sql } }) =>
        sql
          .exec(
            "SELECT created_at FROM onboarding_progress WHERE member_id='reader' AND step_id='read'",
          )
          .one(),
      );
      expect(read).toEqual({ created_at: 3 });
    }
  },
);

it('enables each installed checklist step with its original marks and awards', async () => {
  const now = new Date('2026-12-01T04:30:00Z');
  const chapter = env.CHAPTER.getByName(crypto.randomUUID());
  await runInDurableObject(chapter, async (_, { storage }) => {
    await storage.deleteAll();
    await installThrough(storage, 24);
    const { sql } = storage;
    sql.exec(`INSERT INTO members(id,user_id,name,role,created_at) VALUES
      ('member','reader','Alma Example','member',1), ('lead','writer','Asta Example','lead',1)`);
    sql.exec(`INSERT INTO onboarding_steps(id,position,kind,title,created_at) VALUES
      ('profile',0,'profile','Complete your profile',1), ('custom',1,'custom','Meet your buddy',1),
      ('claude',2,'claude','Connect Claude',1)`);
    sql.exec(`INSERT INTO onboarding_progress(member_id,step_id,created_at) VALUES
      ('member','profile',2), ('member','custom',3),
      ('lead','profile',2), ('lead','custom',4), ('lead','claude',5)`);
    sql.exec(`INSERT INTO xp_ledger(id,member_id,kind,amount,created_at)
      VALUES ('original-award','lead','onboarding',30,5)`);
  });

  await evictDurableObject(chapter);
  const ownSteps = () => chapter.onboardingFor('reader');
  const expected = [
    { id: 'profile', enabled: true },
    { id: 'custom', enabled: true },
    { id: 'claude', enabled: true },
  ];
  expect(await chapter.manageOnboarding('writer', now)).toMatchObject({ steps: expected });
  expect(await chapter.manageOnboarding('reader', now)).toBeUndefined();
  expect(await ownSteps()).toMatchObject([
    { kind: 'profile', done: true },
    { kind: 'custom', done: true },
    { kind: 'claude', done: false },
  ]);
  expect(
    await chapter.manageOnboarding('writer', now, {
      kind: 'include',
      id: 'claude',
      enabled: false,
    }),
  ).toBeDefined();
  await chapter.manageOnboarding('writer', now, { kind: 'include', id: 'claude', enabled: true });
  await Promise.all([chapter.connected('reader'), chapter.connected('reader')]);
  await chapter.tickCustom('reader', 'custom');
  await evictDurableObject(chapter);
  const facts = await runInDurableObject(chapter, (_, { storage: { sql } }) => ({
    historical: sql
      .exec(
        'SELECT member_id,step_id,created_at FROM onboarding_progress WHERE created_at <= 5 ORDER BY member_id,created_at',
      )
      .toArray(),
    awards: sql
      .exec("SELECT id,member_id,amount FROM xp_ledger WHERE kind='onboarding' ORDER BY member_id")
      .toArray(),
  }));
  expect(facts.historical).toEqual([
    { member_id: 'lead', step_id: 'profile', created_at: 2 },
    { member_id: 'lead', step_id: 'custom', created_at: 4 },
    { member_id: 'lead', step_id: 'claude', created_at: 5 },
    { member_id: 'member', step_id: 'profile', created_at: 2 },
    { member_id: 'member', step_id: 'custom', created_at: 3 },
  ]);
  expect(facts.awards).toMatchObject([
    { member_id: 'lead', amount: 30, id: 'original-award' },
    { member_id: 'member', amount: 30 },
  ]);
});
