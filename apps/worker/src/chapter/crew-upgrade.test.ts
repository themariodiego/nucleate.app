import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { expect, it } from 'vitest';
import { startingSettings } from '@nucleate/shared';
import { clock } from '../clock';
import { createDraft, decide, editDraft } from './event-planning';
import { submitProposal } from './proposals';
import { settings } from './schema';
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
  const lead = { id: 'greta', role: 'lead' } as const;
  const owner = { id: 'nora', role: 'member' } as const;
  const rows = (sql: SqlStorage) => ({
    proposals: sql.exec('SELECT * FROM proposals ORDER BY id').toArray(),
    events: sql.exec('SELECT * FROM events ORDER BY id').toArray(),
    publications: sql.exec('SELECT * FROM publications ORDER BY id').toArray(),
  });
  const before = await runInDurableObject(chapter, async (_, { storage }) => {
    await storage.deleteAll();
    const db = drizzle(storage, { casing: 'snake_case' });
    const entries = migrations.journal.entries.filter((entry) => entry.idx <= 33);
    await migrate(db, { ...migrations, journal: { entries } });
    db.transaction((tx) => {
      for (const member of [lead, owner])
        storage.sql.exec(
          'INSERT INTO members(id,user_id,name,role,created_at) VALUES(?,?,?,?,?)',
          member.id,
          member.id,
          member.id,
          member.role,
          now.getTime(),
        );
      tx.insert(settings)
        .values({
          ...startingSettings,
          currency: 'KWD',
          budgetLimitMinor: 95007,
          name: 'Gamma',
          id: 'chapter',
          updatedAt: now,
        })
        .run();
      const proposal = {
        id: 'exchange',
        expectedMember: owner.id,
        title: 'Skills exchange',
        goal: 'Meet the team',
        audience: 'Members',
        needs: 'Badges',
        roughDate: '2027-03-12',
        budgetMinor: 95007,
        currency: 'KWD',
      };
      expect(submitProposal(tx, owner.id, proposal, now)).toBe('saved');
      expect(
        decide(tx, lead, proposal.id, { expectedMember: lead.id, base: 0, action: 'approve' }, now),
      ).toBe('saved');
      tx.update(settings).set({ currency: 'JPY', budgetLimitMinor: null }).run();
      expect(
        createDraft(tx, lead, { expectedMember: lead.id, id: 'desk', title: 'Desk' }, now),
      ).toBe('saved');
      for (const [actor, id, title] of [
        [owner, 'proposal-exchange', 'Skills exchange'],
        [lead, 'draft-desk', 'Desk'],
      ] as const) {
        expect(
          editDraft(
            tx,
            actor,
            id,
            {
              expectedMember: actor.id,
              base: 0,
              publish: true,
              title,
              description: 'Meet the team',
              audience: 'Members',
              location: 'Commons',
              startsAt: '2027-03-12T12:00:00.000Z',
              endsAt: '2027-03-12T13:00:00.000Z',
              capacity: 6,
            },
            now,
          ),
        ).toBe('saved');
      }
    });
    return rows(storage.sql);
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
  expect(await runInDurableObject(chapter, (_, { storage }) => rows(storage.sql))).toEqual(before);
});
