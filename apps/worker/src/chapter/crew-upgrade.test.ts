import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { expect, it } from 'vitest';
import { clock } from '../clock';
import migrations from '../../migrations/chapter/migrations';

it.each([26, 31])(
  'opens an event installed at migration %i and preserves its board without introducing an approved estimate',
  async (installed) => {
    const chapter = env.CHAPTER.getByName(crypto.randomUUID());
    await runInDurableObject(chapter, async (_, { storage }) => {
      await storage.deleteAll();
      const entries = migrations.journal.entries.filter((entry) => entry.idx <= installed);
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
      if (installed === 31) {
        storage.sql.exec(
          "INSERT INTO proposals(id,proposer_id,title,goal,audience,needs,rough_date,budget_minor,currency,status,created_at) VALUES ('proposal','nora','Open lab','Meet','Members','A room','2027-01-21',16000,'EUR','proposed',1)",
        );
        storage.sql.exec(
          "INSERT INTO proposal_comments(id,proposal_id,author_id,body,created_at) VALUES ('comment','proposal','nora','Which room?',2)",
        );
        storage.sql.exec(
          "INSERT INTO signups(event_id,member_id,status,created_at,device_zone) VALUES ('old','nora','confirmed',1,'America/Los_Angeles')",
        );
        storage.sql.exec(
          "INSERT INTO event_reminders(id,event_id,member_id,created_at,read) VALUES ('reminder','old','nora',?,1)",
          clock.now().getTime(),
        );
      }
    });
    await evictDurableObject(chapter);
    const old = await chapter.crewFor('nora', 'old');
    expect(old).toMatchObject({
      title: 'Team meetup',
      roles: [],
      tasks: [],
      budget: { currency: 'DKK', approved: null, lines: [] },
    });
    if (installed === 31) {
      await runInDurableObject(chapter, (_, { storage }) => {
        const { sql } = storage;
        expect(sql.exec('SELECT budget_minor, currency, status FROM proposals').one()).toEqual({
          budget_minor: 16000,
          currency: 'EUR',
          status: 'proposed',
        });
        expect(sql.exec('SELECT proposal_id, body FROM proposal_comments').one()).toEqual({
          proposal_id: 'proposal',
          body: 'Which room?',
        });
        expect(sql.exec('SELECT event_id, status, device_zone FROM signups').one()).toEqual({
          event_id: 'old',
          status: 'confirmed',
          device_zone: 'America/Los_Angeles',
        });
        expect(sql.exec('SELECT event_id, read FROM event_reminders').one()).toEqual({
          event_id: 'old',
          read: 1,
        });
      });
    }
    const board = await chapter.tasksFor('nora');
    expect(board?.tasks.map((task) => [task.id, task.event])).toEqual([['old-task', undefined]]);
  },
);

it('upgrades a populated 0033 chapter with an approved event and a directly created event', async () => {
  const chapter = env.CHAPTER.getByName(crypto.randomUUID());
  const now = new Date('2027-01-12T12:00:00Z');
  const startsAt = new Date('2027-03-12T12:00:00.000Z').getTime();
  const endsAt = new Date('2027-03-12T13:00:00.000Z').getTime();
  const lead = { id: 'greta', role: 'lead' } as const;
  const owner = { id: 'nora', role: 'member' } as const;
  const rows = (sql: SqlStorage) => ({
    proposals: sql.exec('SELECT * FROM proposals ORDER BY id').toArray(),
    events: sql
      .exec(
        'SELECT id, owner_id, title, description, location, audience, starts_at, ends_at, published_at, capacity, approved_budget_minor, budget_currency, version, creation_title FROM events ORDER BY id',
      )
      .toArray(),
    publications: sql.exec('SELECT * FROM publications ORDER BY id').toArray(),
  });
  const before = await runInDurableObject(chapter, async (_, { storage }) => {
    await storage.deleteAll();
    const db = drizzle(storage, { casing: 'snake_case' });
    const entries = migrations.journal.entries.filter((entry) => entry.idx <= 33);
    await migrate(db, { ...migrations, journal: { entries } });
    const { sql } = storage;
    for (const member of [lead, owner])
      sql.exec(
        'INSERT INTO members(id,user_id,name,role,created_at) VALUES(?,?,?,?,?)',
        member.id,
        member.id,
        member.id,
        member.role,
        now.getTime(),
      );
    sql.exec(
      "INSERT INTO settings(id,name,time_zone,week_start,accent,leaderboard,xp_small,xp_medium,xp_large,currency,budget_limit_minor,updated_at) VALUES('chapter','Gamma','UTC','monday','green','opt-out',10,25,50,'JPY',NULL,?)",
      now.getTime(),
    );
    sql.exec(
      "INSERT INTO proposals(id,proposer_id,title,goal,audience,needs,rough_date,budget_minor,currency,status,created_at,version,first_lead_id,last_decision) VALUES('exchange',?,'Skills exchange','Meet the team','Members','Badges','2027-03-12',95007,'KWD','approved',?,1,?,?)",
      owner.id,
      now.getTime(),
      lead.id,
      JSON.stringify({ expectedMember: lead.id, base: 0, action: 'approve' }),
    );
    sql.exec(
      "INSERT INTO events(id,owner_id,title,description,location,audience,starts_at,ends_at,published_at,capacity,approved_budget_minor,budget_currency,version,creation_title) VALUES('proposal-exchange',?,'Skills exchange','Meet the team','Commons','Members',?,?,?,6,95007,'KWD',1,NULL),('draft-desk',?,'Desk','Meet the team','Commons','Members',?,?,?,6,NULL,'JPY',1,'Desk')",
      owner.id,
      startsAt,
      endsAt,
      now.getTime(),
      lead.id,
      startsAt,
      endsAt,
      now.getTime(),
    );
    sql.exec(
      "INSERT INTO publications(id,kind,member_id,title,body,published_at) VALUES('proposal-exchange','event',?,'Skills exchange','Meet the team',?),('draft-desk','event',?,'Desk','Meet the team',?)",
      owner.id,
      now.getTime(),
      lead.id,
      now.getTime(),
    );
    return rows(sql);
  });
  await evictDurableObject(chapter);
  expect(await chapter.crewFor(owner.id, 'proposal-exchange', owner.id)).toMatchObject({
    roles: [],
    tasks: [],
    budget: { currency: 'KWD', approved: 95007, lines: [] },
  });
  expect(await chapter.crewFor(lead.id, 'proposal-exchange', lead.id)).toMatchObject({
    budget: null,
  });
  expect(await chapter.crewFor(lead.id, 'draft-desk', lead.id)).toMatchObject({
    budget: { currency: 'JPY', approved: null, lines: [] },
  });
  const after = await runInDurableObject(chapter, (_, { storage }) => ({
    preserved: rows(storage.sql),
    imported: storage.sql
      .exec('SELECT id, imported_attendance, imported_signups FROM events ORDER BY id')
      .toArray(),
  }));
  expect(after.preserved).toEqual(before);
  expect(after.imported).toEqual([
    { id: 'draft-desk', imported_attendance: null, imported_signups: null },
    { id: 'proposal-exchange', imported_attendance: null, imported_signups: null },
  ]);
});
