import { chapterContentExportSchema } from '@nucleate/shared/privacy-data';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import { resetDemoData } from '../demo/demo';
import worker from '../index';

const origin = 'https://nucleate.test';
const json = { 'Content-Type': 'application/json' };

async function ask(path: string, init?: RequestInit) {
  const after = createExecutionContext();
  const response = await worker.fetch(new Request(origin + path, init), env, after);
  await waitOnExecutionContext(after);
  return response;
}

async function signedIn(person: string) {
  const door = await ask(`/api/demo/session/${person}`, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const [cookie = ''] = door.headers.getSetCookie();
  return { Origin: origin, Cookie: cookie.split(';', 1).join(), ...json };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetDemoData(env, clock.now(), true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Story 12.8 AC3: Complete audit history and zero-PII invitation logging', () => {
  it('records role change, pause, resume, removal, invitations sent/cancelled (zero emails), XP correction, and settings in order', async () => {
    const [lead, member, betaLead] = await Promise.all([
      signedIn('alpha.lead'),
      signedIn('alpha.member1'),
      signedIn('beta.lead'),
    ]);

    const invitedEmail = 'secret-invitee-a30@nucleate.test';

    // 1. Send invitation (1 member)
    const inviteRes = await ask('/api/c/alpha/invitations', {
      method: 'POST',
      headers: lead,
      body: JSON.stringify({ people: [{ email: invitedEmail, role: 'member' }] }),
    });
    expect(inviteRes.status).toBe(201);
    const pending = await inviteRes.json<{ invitations: { id: string; email: string }[] }>();
    const invId = pending.invitations.find((row) => row.email === invitedEmail)?.id;
    expect(invId).toBeTruthy();

    // 2. Cancel invitation
    const cancelRes = await ask(`/api/c/alpha/invitations/${invId}`, {
      method: 'DELETE',
      headers: lead,
    });
    expect(cancelRes.status).toBe(204);

    // 3. Role change: member1 from member -> coordinator
    const roleRes = await ask('/api/c/alpha/people/member-demo-alpha.member1', {
      method: 'PATCH',
      headers: lead,
      body: JSON.stringify({ role: 'coordinator' }),
    });
    expect(roleRes.status).toBe(200);

    // No-op role change should NOT add a duplicate entry.
    const sameRoleRes = await ask('/api/c/alpha/people/member-demo-alpha.member1', {
      method: 'PATCH',
      headers: lead,
      body: JSON.stringify({ role: 'coordinator' }),
    });
    expect(sameRoleRes.status).toBe(200);

    // 4. Pause member1
    const pauseRes = await ask('/api/c/alpha/people/member-demo-alpha.member1', {
      method: 'PATCH',
      headers: lead,
      body: JSON.stringify({ status: 'paused' }),
    });
    expect(pauseRes.status).toBe(200);

    // 5. Resume member1
    const resumeRes = await ask('/api/c/alpha/people/member-demo-alpha.member1', {
      method: 'PATCH',
      headers: lead,
      body: JSON.stringify({ status: 'active' }),
    });
    expect(resumeRes.status).toBe(200);

    // 6. XP correction on member1
    const xpRes = await ask(
      `/api/c/alpha/people/member-demo-alpha.member1/xp-corrections/${crypto.randomUUID()}`,
      {
        method: 'PUT',
        headers: lead,
        body: JSON.stringify({ xp: 15, reason: 'Helped coordinate orientation.' }),
      },
    );
    expect(xpRes.status).toBe(200);

    // 7. Remove member2
    const removeRes = await ask('/api/c/alpha/people/member-demo-alpha.member2', {
      method: 'PATCH',
      headers: lead,
      body: JSON.stringify({ status: 'removed' }),
    });
    expect(removeRes.status).toBe(200);

    // 8. Chapter setting change
    const settingRes = await ask('/api/c/alpha/settings', {
      method: 'PATCH',
      headers: lead,
      body: JSON.stringify({ accent: 'purple' }),
    });
    expect(settingRes.status).toBe(200);

    // Read Settings -> History as Alpha's lead.
    const settingsRes = await ask('/api/c/alpha/settings', { headers: lead });
    expect(settingsRes.status).toBe(200);
    const rawSettings = await settingsRes.text();
    // Answer A30: invited email address MUST NEVER appear anywhere in settings history!
    expect(rawSettings).not.toContain(invitedEmail);
    expect(rawSettings).not.toContain('secret-invitee');

    const parsed = chapterSettingsSchema.parse(JSON.parse(rawSettings));
    const summary = parsed.history.map((entry) =>
      'setting' in entry
        ? { kind: 'setting', setting: entry.setting, from: entry.from, to: entry.to }
        : entry,
    );

    expect(summary).toMatchObject([
      { kind: 'setting', setting: 'accent', from: 'green', to: 'purple' },
      { kind: 'member-removed', by: 'Asta Example', member: 'Anton Example' },
      {
        kind: 'xp-corrected',
        by: 'Asta Example',
        member: 'Alma Example',
        xp: 15,
        reason: 'Helped coordinate orientation.',
      },
      { kind: 'membership-resumed', by: 'Asta Example', member: 'Alma Example' },
      { kind: 'membership-paused', by: 'Asta Example', member: 'Alma Example' },
      {
        kind: 'role-changed',
        by: 'Asta Example',
        member: 'Alma Example',
        from: 'member',
        to: 'coordinator',
      },
      { kind: 'invitation-cancelled', by: 'Asta Example', role: 'member', count: 1 },
      { kind: 'invitation-sent', by: 'Asta Example', role: 'member', count: 1 },
    ]);

    // Non-leads get 403; another chapter's lead gets 404.
    expect((await ask('/api/c/alpha/settings', { headers: member })).status).toBe(403);
    expect((await ask('/api/c/alpha/settings', { headers: betaLead })).status).toBe(404);

    // Chapter content export includes all new visible audit kinds and zero invited email addresses.
    const exportRes = await ask('/api/c/alpha/export', { headers: lead });
    expect(exportRes.status).toBe(200);
    const rawExport = await exportRes.text();
    expect(rawExport).not.toContain(invitedEmail);
    const exported = chapterContentExportSchema.parse(JSON.parse(rawExport));
    expect(exported.history.map((entry) => entry.kind)).toEqual(
      expect.arrayContaining([
        'setting',
        'member-removed',
        'xp-corrected',
        'membership-resumed',
        'membership-paused',
        'role-changed',
        'invitation-cancelled',
        'invitation-sent',
      ]),
    );
    expect(exported.history.some((entry) => entry.kind === 'membership-removed')).toBe(false);
  });

  it('groups multi-role batch invitations by role without storing any email address', async () => {
    const lead = await signedIn('alpha.lead');
    const emails = [
      'batch1@nucleate.test',
      'batch2@nucleate.test',
      'batch3@nucleate.test',
    ] as const;
    const res = await ask('/api/c/alpha/invitations', {
      method: 'POST',
      headers: lead,
      body: JSON.stringify({
        people: [
          { email: emails[0], role: 'member' },
          { email: emails[1], role: 'member' },
          { email: emails[2], role: 'coordinator' },
        ],
      }),
    });
    expect(res.status).toBe(201);

    const settingsRes = await ask('/api/c/alpha/settings', { headers: lead });
    const raw = await settingsRes.text();
    for (const email of emails) expect(raw).not.toContain(email);
    const parsed = chapterSettingsSchema.parse(JSON.parse(raw));
    expect(parsed.history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'invitation-sent',
          by: 'Asta Example',
          role: 'member',
          count: 2,
        }),
        expect.objectContaining({
          kind: 'invitation-sent',
          by: 'Asta Example',
          role: 'coordinator',
          count: 1,
        }),
      ]),
    );
  });
});
