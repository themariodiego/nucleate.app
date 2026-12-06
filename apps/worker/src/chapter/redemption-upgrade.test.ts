import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { expect, it } from 'vitest';
import migrations from '../../migrations/chapter/migrations';

it('gives distinct stable references to unfinished memberships from before redemption tracking', async () => {
  const chapter = env.CHAPTER.getByName(crypto.randomUUID());
  await runInDurableObject(chapter, async (_, { storage }) => {
    await storage.deleteAll();
    const entries = migrations.journal.entries.filter((entry) => entry.idx <= 37);
    await migrate(drizzle(storage), { ...migrations, journal: { entries } });
    for (const [id, name, role] of [
      ['lead', 'Asta Example', 'lead'],
      ['first', '', 'member'],
      ['second', '', 'member'],
    ] as const) {
      storage.sql.exec(
        'INSERT INTO members(id,user_id,name,role,created_at) VALUES(?,?,?,?,1)',
        id,
        id,
        name,
        role,
      );
    }
  });
  await evictDurableObject(chapter);
  const read = () => chapter.awaitingName('lead', 'lead');
  const list = await read();
  if (!list || list === 'identity') throw new Error('The upgraded list is missing.');
  expect(list.members.map((row) => row.id)).toEqual(['first', 'second']);
  expect(new Set(list.members.map((row) => row.reference)).size).toBe(2);
  expect(list.members).toEqual(list.members.map(({ id, reference }) => ({ id, reference })));
  for (const { id, reference } of list.members) {
    expect((await chapter.profileOf(id))?.registrationReference).toBe(reference);
    expect(await chapter.personFor('lead', id)).toBeUndefined();
  }
  expect(await chapter.profileOf('lead')).not.toHaveProperty('registrationReference');
  await evictDurableObject(chapter);
  expect(await read()).toEqual(list);
});
