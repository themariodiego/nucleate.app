import { runInDurableObject, evictDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { expect, it } from 'vitest';
import migrations from '../../migrations/chapter/migrations';

it('upgrades a populated 0035 chapter with its registration, crew, earned XP and chapter feed intact', async () => {
  const chapter = env.CHAPTER.getByName(crypto.randomUUID());
  await runInDurableObject(chapter, async (_, { storage }) => {
    await storage.deleteAll();
    await migrate(drizzle(storage), {
      ...migrations,
      journal: { entries: migrations.journal.entries.filter((entry) => entry.idx <= 35) },
    });
    const sql = storage.sql;
    sql.exec(
      "INSERT INTO members(id,user_id,name,role,created_at) VALUES ('owner','owner','Nora Example','member',1),('crew','crew','Carl Example','member',1)",
    );
    sql.exec(
      "INSERT INTO events(id,owner_id,title,description,location,audience,starts_at,ends_at,published_at,capacity) VALUES ('workshop','owner','Welcome workshop','Meet','Commons','Members',1,2,1,6)",
    );
    sql.exec(
      "INSERT INTO signups(event_id,member_id,status,created_at) VALUES ('workshop','crew','confirmed',1)",
    );
    sql.exec(
      "INSERT INTO event_roles(id,event_id,name,holder_id) VALUES ('host','workshop','Host','crew')",
    );
    sql.exec(
      "INSERT INTO publications(id,kind,member_id,title,body,published_at) VALUES ('workshop','event','owner','Welcome workshop','Meet',1)",
    );
    sql.exec(
      "INSERT INTO feed_feedback(item_id,member_id,key,created_at) VALUES ('publication-workshop','crew','cheer',1)",
    );
    sql.exec(
      "INSERT INTO xp_ledger(id,member_id,kind,amount,created_at) VALUES ('started','crew','onboarding',30,1)",
    );
  });
  await evictDurableObject(chapter);
  expect(await chapter.crewFor('owner', 'workshop', 'owner')).toMatchObject({
    roles: [{ holder: 'Carl Example' }],
    wrapCount: 0,
    wrapUp: null,
  });
  const before = await chapter.feedFor('crew');
  expect(before).toMatchObject({ xp: 30, mine: [{ kind: 'onboarding', xp: 30 }] });
  const change = {
    kind: 'wrap',
    expectedMember: 'owner',
    attended: 4,
    worked: 'The room was ready.',
    change: 'Allow more time.',
  } as const;
  await chapter.crewFor('owner', 'workshop', change);
  await evictDurableObject(chapter);
  await chapter.crewFor('owner', 'workshop', change);
  const after = await chapter.feedFor('crew');
  expect(after).toMatchObject({
    xp: 45,
    mine: [
      { kind: 'event-crew', xp: 15 },
      { kind: 'onboarding', xp: 30 },
    ],
  });
  expect(after?.items).toEqual(expect.arrayContaining(before?.items ?? []));
  await runInDurableObject(chapter, (_, { storage: { sql } }) => {
    expect(sql.exec('SELECT status,present FROM signups').one()).toEqual({
      status: 'confirmed',
      present: 0,
    });
    expect(sql.exec('PRAGMA foreign_key_check').toArray()).toEqual([]);
  });
});
