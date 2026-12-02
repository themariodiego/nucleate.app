import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { expect, it } from 'vitest';
import migrations from '../../migrations/chapter/migrations';

it('opens an installed event and preserves its board without introducing an approved estimate', async () => {
  const chapter = env.CHAPTER.getByName(crypto.randomUUID());
  await runInDurableObject(chapter, async (_, { storage }) => {
    await storage.deleteAll();
    const entries = migrations.journal.entries.filter((entry) => entry.idx <= 26);
    await migrate(drizzle(storage), { ...migrations, journal: { entries } });
    storage.sql.exec(
      "INSERT INTO members(id,user_id,name,role,created_at) VALUES ('nora','nora','Nora Example','member',1)",
    );
    storage.sql.exec(
      "INSERT INTO events(id,owner_id,title,description,location,audience,starts_at,ends_at,published_at,capacity) VALUES ('old','nora','Team meetup','Hello','Commons','Anyone',1,2,1,6)",
    );
    storage.sql.exec(
      "INSERT INTO tasks(id,title,state,created_at) VALUES ('old-task','Set up the room','open',1)",
    );
  });
  await evictDurableObject(chapter);
  const old = await chapter.crewFor('nora', 'old');
  expect(old).toMatchObject({
    title: 'Team meetup',
    roles: [],
    tasks: [],
    budget: { currency: 'DKK', approved: null, lines: [] },
  });
  const board = await chapter.tasksFor('nora');
  expect(board?.tasks.map((task) => [task.id, task.event])).toEqual([['old-task', undefined]]);
});
