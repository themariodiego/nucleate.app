import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import {
  chapterContentExportSchema,
  deleteAccountRefusedSchema,
  deleteAccountResultSchema,
  formerMemberName,
  memberDataExportSchema,
} from '@nucleate/shared/privacy-data';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { loginTokens, memberships, sessions, users } from '../directory/schema';
import worker from '../index';

const origin = 'https://nucleate.test';
const baseTime = Date.parse('2037-05-01T10:00:00Z');
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const at = (ms: number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(ms));
};

async function signedIn(person: string, chapter = 'alpha') {
  const door = await ask('/api/demo/session/' + person, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const headers = {
    Origin: origin,
    Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    'Content-Type': 'application/json',
  };
  const send = (path: string, body?: unknown, method = 'POST', extra?: Record<string, string>) =>
    ask(`/api/c/${chapter}${path}`, {
      method,
      headers: { ...headers, ...extra },
      body: method === 'GET' || body === undefined ? null : JSON.stringify(body),
    });
  return { headers, send };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  at(baseTime);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

describe('AC1: GET /api/c/:chapter/me/export', () => {
  it('enforces auth, chapter isolation, expected-member binding, and no-store attachment headers', async () => {
    const [member1, betaLead] = await Promise.all([
      signedIn('alpha.member1'),
      signedIn('beta.lead'),
    ]);

    expect((await ask('/api/c/alpha/me/export')).status).toBe(401);
    expect((await betaLead.send('/me/export', undefined, 'GET')).status).toBe(404);
    expect(
      (
        await member1.send('/me/export', undefined, 'GET', {
          'X-Expected-Member': 'member-demo-alpha.lead',
        })
      ).status,
    ).toBe(412);

    const ok = await member1.send('/me/export', undefined, 'GET', {
      'X-Expected-Member': 'member-demo-alpha.member1',
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(ok.headers.get('Cache-Control')).toContain('no-store');
    expect(ok.headers.get('Content-Disposition')).toBe(
      'attachment; filename="nucleate-alpha-my-data.json"',
    );
    const parsed = memberDataExportSchema.parse(await ok.json());
    expect(parsed.chapter.slug).toBe('alpha');
    expect(parsed.account.email).toBe('alpha.member1@nucleate.test');
    expect(parsed.profile.id).toBe('member-demo-alpha.member1');
  });

  it('exports all personal data of this member while excluding every other member’s private data', async () => {
    const [lead, member1, member2] = await Promise.all([
      signedIn('alpha.lead'),
      signedIn('alpha.member1'),
      signedIn('alpha.member2'),
    ]);

    // Seed private data for member1.
    const focus1 = crypto.randomUUID();
    expect(
      (
        await member1.send('/sessions', {
          id: focus1,
          label: 'Member1 private study',
          taskId: null,
          minutes: 25,
        })
      ).status,
    ).toBe(201);
    at(baseTime + 30 * 60_000);
    expect(
      (
        await member1.send(`/sessions/${focus1}/end`, {
          record: { done: 'Finished member1 study notes.', share: false },
        })
      ).status,
    ).toBe(200);
    expect((await member1.send('/sessions/goal', { hours: 6 }, 'PUT')).status).toBe(200);
    expect(
      (
        await member1.send('/goals', {
          id: crypto.randomUUID(),
          title: 'Member1 secret goal',
          note: 'Private member1 goal note',
          sharedWithLeads: false,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await member1.send('/one-on-ones', {
          id: crypto.randomUUID(),
          partnerId: 'member-demo-alpha.lead',
          date: '2037-05-10',
          agenda: 'Member1 1:1 agenda',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await member1.send('/feedback', {
          clientId: crypto.randomUUID(),
          kind: 'idea',
          body: 'Member1 private feedback body',
          page: '/alpha/home',
          appVersion: '0.1.0',
          shareNameWithMaintainers: false,
        })
      ).status,
    ).toBe(200);

    // Seed private data for member2 + chapter Slack webhook + partner contact that must NEVER appear in member1's export.
    const focus2 = crypto.randomUUID();
    expect(
      (
        await member2.send('/sessions', {
          id: focus2,
          label: 'Member2 TOP SECRET focus',
          taskId: null,
          minutes: 25,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await member2.send('/goals', {
          id: crypto.randomUUID(),
          title: 'Member2 TOP SECRET goal',
          note: 'Do not leak to member1',
          sharedWithLeads: false,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await member2.send('/one-on-ones', {
          id: crypto.randomUUID(),
          partnerId: 'member-demo-alpha.lead',
          date: '2037-05-11',
          agenda: 'Member2 TOP SECRET 1:1',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await lead.send(
          '/slack',
          {
            webhookUrl: 'https://hooks.slack.com/services/T0SECRET/B0SECRET/WebhookSecretToken999',
          },
          'PUT',
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await lead.send('/partners', {
          requestId: crypto.randomUUID(),
          name: 'Secret Sponsor Org',
          ask: 'Funding',
          ownerId: 'member-demo-alpha.lead',
          stage: 'lead',
          contacts: [
            {
              name: 'Confidential Partner Person',
              role: 'VP',
              email: 'secret.partner@example.org',
              source: 'Conference',
            },
          ],
        })
      ).status,
    ).toBe(200);

    const res = await member1.send('/me/export', undefined, 'GET');
    expect(res.status).toBe(200);
    const raw = await res.text();
    const data = memberDataExportSchema.parse(JSON.parse(raw));

    expect(data.focusSessions).toHaveLength(1);
    expect(data.focusSessions[0]?.label).toBe('Member1 private study');
    expect(data.weeklyFocusGoalHours).toBe(6);
    expect(data.seasonGoals.map((g) => g.title)).toContain('Member1 secret goal');
    expect(data.oneOnOnes.map((m) => m.agenda)).toContain('Member1 1:1 agenda');
    expect(data.feedback.map((f) => f.body)).toContain('Member1 private feedback body');

    for (const forbidden of [
      'Member2 TOP SECRET focus',
      'Member2 TOP SECRET goal',
      'Member2 TOP SECRET 1:1',
      'alpha.member2@nucleate.test',
      'alpha.lead@nucleate.test',
      'WebhookSecretToken999',
      'Confidential Partner Person',
      'secret.partner@example.org',
    ]) {
      expect(raw).not.toContain(forbidden);
    }
  });
});

describe('AC2: DELETE /api/c/:chapter/me', () => {
  it('enforces CSRF Origin, auth, expected-member binding, and refuses sole active lead with 409', async () => {
    const [lead, member1] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);

    expect(
      (await ask('/api/c/alpha/me', { method: 'DELETE', headers: { Origin: origin } })).status,
    ).toBe(401);
    // Missing Origin header fails fromOwnPage CSRF protection.
    expect(
      (
        await ask('/api/c/alpha/me', {
          method: 'DELETE',
          headers: { Cookie: member1.headers.Cookie },
        })
      ).status,
    ).toBe(403);
    // Wrong expected member returns 412.
    expect(
      (
        await member1.send('/me', undefined, 'DELETE', {
          'X-Expected-Member': 'member-demo-alpha.lead',
        })
      ).status,
    ).toBe(412);

    // Alpha has only one active lead initially -> 409 lastLead.
    const soleLeadRes = await lead.send('/me', undefined, 'DELETE', {
      'X-Expected-Member': 'member-demo-alpha.lead',
    });
    expect(soleLeadRes.status).toBe(409);
    expect(deleteAccountRefusedSchema.parse(await soleLeadRes.json())).toEqual({
      refused: 'lastLead',
    });
    // Sole lead is still signed in and intact.
    expect((await lead.send('/me', undefined, 'GET')).status).toBe(200);
  });

  it('erases PII and private data, turns past items into Former member, revokes sessions, deletes directory user, and logs zero-PII audit entry', async () => {
    const [lead, member1] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);
    // Open a second browser session for member1 to verify ALL sessions are revoked.
    const secondBrowser = await signedIn('alpha.member1');

    // Give member1 rich shared and private history.
    const createdTask = await lead.send('/tasks', {
      title: 'Prepare lab banners',
      why: 'Guests need signage.',
      done: 'Banners printed.',
      size: 'small',
      state: 'open',
      teamId: null,
      due: null,
      playbookId: null,
    });
    expect(createdTask.status).toBe(201);
    const { id: taskId } = await createdTask.json<{ id: string }>();

    expect((await member1.send(`/tasks/${taskId}/claim`)).status).toBe(200);
    expect(
      (await member1.send(`/tasks/${taskId}/comments`, { body: 'Working on banners now.' })).status,
    ).toBe(201);
    expect(
      (
        await member1.send(`/tasks/${taskId}/submit`, {
          note: 'Banners ready.',
          links: ['https://example.com/banners'],
        })
      ).status,
    ).toBe(200);
    expect((await lead.send(`/tasks/${taskId}/approve`)).status).toBe(200);

    // Private items for member1.
    const focusId = crypto.randomUUID();
    expect(
      (
        await member1.send('/sessions', {
          id: focusId,
          label: 'Should be deleted on account deletion',
          taskId: null,
          minutes: 25,
        })
      ).status,
    ).toBe(201);
    expect((await member1.send('/sessions/goal', { hours: 5 }, 'PUT')).status).toBe(200);
    expect(
      (
        await member1.send('/goals', {
          id: crypto.randomUUID(),
          title: 'Goal to erase',
          note: 'Private note to erase',
          sharedWithLeads: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await member1.send('/one-on-ones', {
          id: crypto.randomUUID(),
          partnerId: 'member-demo-alpha.lead',
          date: '2037-05-12',
          agenda: '1:1 to erase',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await member1.send('/feedback', {
          clientId: crypto.randomUUID(),
          kind: 'praise',
          body: 'Feedback to erase',
          page: '/alpha/home',
          appVersion: '0.1.0',
          shareNameWithMaintainers: false,
        })
      ).status,
    ).toBe(200);

    // Member1 deletes their own account.
    const deleted = await member1.send('/me', undefined, 'DELETE', {
      'X-Expected-Member': 'member-demo-alpha.member1',
    });
    expect(deleted.status).toBe(200);
    expect(deleteAccountResultSchema.parse(await deleted.json())).toEqual({
      deleted: true,
      remainingChapters: 0,
    });

    // Both browser sessions are immediately revoked.
    expect((await ask('/api/session', { headers: member1.headers })).status).toBe(401);
    expect((await ask('/api/session', { headers: secondBrowser.headers })).status).toBe(401);
    expect((await member1.send('/me', undefined, 'GET')).status).toBe(401);

    // Directory user, sessions, login_tokens, and memberships are all gone.
    const directory = openDirectory(env);
    expect(
      await directory.select().from(users).where(eq(users.id, 'demo-alpha.member1')).all(),
    ).toEqual([]);
    expect(
      await directory
        .select()
        .from(memberships)
        .where(eq(memberships.userId, 'demo-alpha.member1'))
        .all(),
    ).toEqual([]);
    expect(
      await directory
        .select()
        .from(sessions)
        .where(eq(sessions.userId, 'demo-alpha.member1'))
        .all(),
    ).toEqual([]);
    expect(
      await directory
        .select()
        .from(loginTokens)
        .where(eq(loginTokens.userId, 'demo-alpha.member1'))
        .all(),
    ).toEqual([]);

    // Past task, comments, and submission stay intact and display "Former member" (no real name!).
    const tasksRes = await lead.send('/tasks', undefined, 'GET');
    expect(tasksRes.status).toBe(200);
    const tasksData = await tasksRes.json<{ tasks: { id: string }[] }>();
    const finishedTask = tasksData.tasks.find((item) => item.id === taskId);
    expect(finishedTask).toBeDefined();
    const taskText = JSON.stringify(finishedTask);
    expect(taskText).toContain(formerMemberName);
    expect(taskText).toContain('Banners ready.');
    expect(taskText).not.toContain('Alma Example');
    expect(taskText).not.toContain('alpha.member1@nucleate.test');

    const activityRes = await lead.send(`/tasks/${taskId}/activity`, undefined, 'GET');
    expect(activityRes.status).toBe(200);
    const activityText = await activityRes.text();
    expect(activityText).toContain(formerMemberName);
    expect(activityText).toContain('Working on banners now.');
    expect(activityText).not.toContain('Alma Example');
    expect(activityText).not.toContain('alpha.member1@nucleate.test');

    // Person endpoint for removed member returns Former member with scrubbed profile fields.
    const personRes = await lead.send('/people/member-demo-alpha.member1', undefined, 'GET');
    expect(personRes.status).toBe(200);
    expect(await personRes.json()).toMatchObject({
      id: 'member-demo-alpha.member1',
      name: formerMemberName,
      status: 'removed',
      line: '',
      work: '',
      skills: [],
      wants: [],
      photo: null,
    });

    // Private tables in chapter store have zero remaining rows for this member.
    const remainingPrivate = await runInDurableObject(
      env.CHAPTER.getByName('demo-alpha'),
      (_, { storage }) => ({
        focus: storage.sql
          .exec(
            "SELECT count(*) as n FROM focus_sessions WHERE member_id = 'member-demo-alpha.member1'",
          )
          .one().n,
        goals: storage.sql
          .exec("SELECT count(*) as n FROM goals WHERE member_id = 'member-demo-alpha.member1'")
          .one().n,
        oneOnOnes: storage.sql
          .exec(
            "SELECT count(*) as n FROM one_on_ones WHERE member_id = 'member-demo-alpha.member1' OR lead_id = 'member-demo-alpha.member1'",
          )
          .one().n,
        feedback: storage.sql
          .exec("SELECT count(*) as n FROM feedback WHERE member_id = 'member-demo-alpha.member1'")
          .one().n,
        weeklyGoals: storage.sql
          .exec(
            "SELECT count(*) as n FROM weekly_goals WHERE member_id = 'member-demo-alpha.member1'",
          )
          .one().n,
      }),
    );
    expect(remainingPrivate).toEqual({
      focus: 0,
      goals: 0,
      oneOnOnes: 0,
      feedback: 0,
      weeklyGoals: 0,
    });

    // Audit history records account deletion under "Former member" with zero PII.
    const settingsRes = await lead.send('/settings', undefined, 'GET');
    expect(settingsRes.status).toBe(200);
    const settingsJson = await settingsRes.json<{
      history: { by: string; kind?: string }[];
    }>();
    const auditEntry = settingsJson.history.find((entry) => entry.kind === 'account-deleted');
    expect(auditEntry).toBeDefined();
    expect(auditEntry?.by).toBe(formerMemberName);
    expect(JSON.stringify(auditEntry)).not.toContain('Alma Example');
    expect(JSON.stringify(auditEntry)).not.toContain('alpha.member1@nucleate.test');
  });

  it('allows a lead to delete their account once another active lead exists', async () => {
    const [lead] = await Promise.all([signedIn('alpha.lead')]);
    // Promote member1 to lead first.
    expect(
      (await lead.send('/people/member-demo-alpha.member1', { role: 'lead' }, 'PATCH')).status,
    ).toBe(200);
    const deleted = await lead.send('/me', undefined, 'DELETE', {
      'X-Expected-Member': 'member-demo-alpha.lead',
    });
    expect(deleted.status).toBe(200);
    expect(deleteAccountResultSchema.parse(await deleted.json())).toEqual({
      deleted: true,
      remainingChapters: 0,
    });
  });

  it('keeps directory user and other chapter membership when a multi-chapter member deletes their account in one chapter', async () => {
    const directory = openDirectory(env);
    await directory
      .insert(memberships)
      .values({
        userId: 'demo-alpha.member1',
        chapterId: 'demo-beta',
        createdAt: new Date(baseTime),
      })
      .onConflictDoNothing();

    const member1 = await signedIn('alpha.member1');
    const deleted = await member1.send('/me', undefined, 'DELETE', {
      'X-Expected-Member': 'member-demo-alpha.member1',
    });
    expect(deleted.status).toBe(200);
    expect(deleteAccountResultSchema.parse(await deleted.json())).toEqual({
      deleted: true,
      remainingChapters: 1,
    });

    // Sessions are revoked, Alpha membership is gone, but directory user & Beta membership stay.
    expect((await ask('/api/session', { headers: member1.headers })).status).toBe(401);
    expect(
      await directory.select().from(users).where(eq(users.id, 'demo-alpha.member1')).all(),
    ).toHaveLength(1);
    expect(
      await directory
        .select({ chapterId: memberships.chapterId })
        .from(memberships)
        .where(eq(memberships.userId, 'demo-alpha.member1'))
        .all(),
    ).toEqual([{ chapterId: 'demo-beta' }]);
  });
});

describe('AC3: GET /api/c/:chapter/export', () => {
  it('allows leads alone, refuses coordinators/members with 403 and other chapters with 404', async () => {
    const [lead, coord, member1, betaLead] = await Promise.all([
      signedIn('alpha.lead'),
      signedIn('alpha.coordinator'),
      signedIn('alpha.member1'),
      signedIn('beta.lead'),
    ]);

    expect((await ask('/api/c/alpha/export')).status).toBe(401);
    expect((await coord.send('/export', undefined, 'GET')).status).toBe(403);
    expect((await member1.send('/export', undefined, 'GET')).status).toBe(403);
    expect((await betaLead.send('/export', undefined, 'GET')).status).toBe(404);
    expect(
      (
        await lead.send('/export', undefined, 'GET', {
          'X-Expected-Member': 'member-demo-alpha.member1',
        })
      ).status,
    ).toBe(412);

    const ok = await lead.send('/export', undefined, 'GET', {
      'X-Expected-Member': 'member-demo-alpha.lead',
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(ok.headers.get('Cache-Control')).toContain('no-store');
    expect(ok.headers.get('Content-Disposition')).toBe(
      'attachment; filename="nucleate-alpha-chapter-export.json"',
    );
    const parsed = chapterContentExportSchema.parse(await ok.json());
    expect(parsed.chapter.slug).toBe('alpha');
    expect(parsed.members.length).toBeGreaterThan(0);
    expect(parsed.playbooks.length).toBeGreaterThan(0);
  });

  it('exports shared chapter content while strictly excluding ALL private data, emails, webhooks, and partner contacts', async () => {
    const [lead, member1] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);

    // Populate every kind of private data to prove zero leakage in chapter export.
    expect(
      (
        await member1.send('/sessions', {
          id: crypto.randomUUID(),
          label: 'PRIVATE FOCUS SESSION LEAK CHECK',
          taskId: null,
          minutes: 25,
        })
      ).status,
    ).toBe(201);
    expect((await member1.send('/sessions/goal', { hours: 9 }, 'PUT')).status).toBe(200);
    expect(
      (
        await member1.send('/goals', {
          id: crypto.randomUUID(),
          title: 'PRIVATE SEASON GOAL LEAK CHECK',
          note: 'Secret goal note',
          sharedWithLeads: false,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await member1.send('/one-on-ones', {
          id: crypto.randomUUID(),
          partnerId: 'member-demo-alpha.lead',
          date: '2037-05-14',
          agenda: 'PRIVATE ONE ON ONE LEAK CHECK',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await member1.send('/feedback', {
          clientId: crypto.randomUUID(),
          kind: 'problem',
          body: 'PRIVATE FEEDBACK LEAK CHECK',
          page: '/alpha/home',
          appVersion: '0.1.0',
          shareNameWithMaintainers: false,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await lead.send(
          '/slack',
          {
            webhookUrl: 'https://hooks.slack.com/services/T0LEAK/B0LEAK/SlackWebhookSecretXYZ',
          },
          'PUT',
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await lead.send('/partners', {
          requestId: crypto.randomUUID(),
          name: 'Private Partner Org',
          ask: 'Venue sponsorship',
          ownerId: 'member-demo-alpha.lead',
          stage: 'lead',
          contacts: [
            {
              name: 'Private Partner Contact',
              role: 'Sponsor Lead',
              email: 'private.partner@example.org',
              source: 'Direct intro',
            },
          ],
        })
      ).status,
    ).toBe(200);

    const res = await lead.send('/export', undefined, 'GET');
    expect(res.status).toBe(200);
    const raw = await res.text();
    const parsed = chapterContentExportSchema.parse(JSON.parse(raw));

    expect(parsed.chapter.name).toBe('Alpha');
    expect(parsed.teams.length).toBeGreaterThan(0);
    expect(parsed.tasks.length).toBeGreaterThan(0);

    for (const forbidden of [
      'PRIVATE FOCUS SESSION LEAK CHECK',
      'PRIVATE SEASON GOAL LEAK CHECK',
      'PRIVATE ONE ON ONE LEAK CHECK',
      'PRIVATE FEEDBACK LEAK CHECK',
      'SlackWebhookSecretXYZ',
      'hooks.slack.com',
      'Private Partner Contact',
      'private.partner@example.org',
      'alpha.lead@nucleate.test',
      'alpha.member1@nucleate.test',
      'alpha.member2@nucleate.test',
      'alpha.coordinator@nucleate.test',
    ]) {
      expect(raw).not.toContain(forbidden);
    }
  });

  it('excludes file links on unpublished event drafts and exports the full non-removal audit history beyond 100 rows', async () => {
    const lead = await signedIn('alpha.lead');

    await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) => {
      const draftEventId = 'event-unpublished-draft-1';
      storage.sql.exec(
        `INSERT INTO events (id, title, description, location, audience, owner_id, starts_at, ends_at, published_at, capacity)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        draftEventId,
        'Secret unpublished draft event',
        'Draft description',
        'Room 404',
        'members',
        'member-demo-alpha.lead',
        baseTime + 86_400_000,
        baseTime + 90_000_000,
        20,
      );
      storage.sql.exec(
        `INSERT INTO file_links (id, target_kind, target_id, url, title, added_by_member_id, client_id, created_at, updated_at)
         VALUES (?, 'event', ?, 'https://docs.google.com/document/d/secret-draft-doc', 'Secret draft deck', 'member-demo-alpha.lead', 'client-draft-link-1', ?, ?)`,
        'link-unpublished-draft-1',
        draftEventId,
        baseTime,
        baseTime,
      );
      // Insert 105 setting audit entries + 1 membership-removed entry to prove no 100-row cap and exclusion of removal receipts.
      for (let i = 0; i < 105; i++) {
        storage.sql.exec(
          `INSERT INTO audit_log (id, member_id, kind, detail, created_at)
           VALUES (?, 'member-demo-alpha.lead', 'setting', '{"setting":"name","from":"Alpha","to":"Alpha"}', ?)`,
          `audit-bulk-${i}`,
          baseTime + i * 1000,
        );
      }
      storage.sql.exec(
        `INSERT INTO audit_log (id, member_id, kind, detail, created_at)
         VALUES ('audit-removal-excluded', 'member-demo-alpha.lead', 'membership-removed', '{"targetId":"m1","reference":"ref-1"}', ?)`,
        baseTime + 200_000,
      );
    });

    const res = await lead.send('/export', undefined, 'GET');
    expect(res.status).toBe(200);
    const raw = await res.text();
    const parsed = chapterContentExportSchema.parse(JSON.parse(raw));

    expect(raw).not.toContain('Secret unpublished draft event');
    expect(raw).not.toContain('Secret draft deck');
    expect(raw).not.toContain('secret-draft-doc');
    expect(parsed.fileLinks.find((link) => link.id === 'link-unpublished-draft-1')).toBeUndefined();
    expect(parsed.history.length).toBeGreaterThanOrEqual(105);
    expect(parsed.history.find((entry) => entry.id === 'audit-removal-excluded')).toBeUndefined();
  });
});
