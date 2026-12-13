import { demoInboxSchema } from '@nucleate/shared';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import {
  releaseEmailPreviewSchema,
  releasePreferenceSchema,
  releaseRefusalSchema,
  releasesListSchema,
  sendReleaseEmailResultSchema,
} from '@nucleate/shared/releases';
import {
  createExecutionContext,
  runInDurableObject,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ChapterStore } from '../chapter/chapter-store';
import worker from '../index';

const origin = 'https://nucleate.test';
const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const json = { 'Content-Type': 'application/json' };

async function ask(path: string, init?: RequestInit) {
  const after = createExecutionContext();
  const answer = await worker.fetch(new Request(origin + path, init), env, after);
  await waitOnExecutionContext(after);
  return answer;
}

async function signedInAs(person: string) {
  const door = await ask(`/api/demo/session/${person}`, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const [cookie = ''] = door.headers.getSetCookie();
  return { Origin: origin, Cookie: cookie.split(';', 1).join() };
}

const asked = (
  as: Record<string, string>,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
) =>
  ask(path, {
    method,
    headers: { ...as, ...(body !== undefined ? json : {}), ...extraHeaders },
    body: body !== undefined ? JSON.stringify(body) : null,
  });

describe('release notes API (story 12.3)', () => {
  beforeEach(async () => {
    expect((await ask('/api/demo/reset', { method: 'POST', headers: seedToken })).status).toBe(204);
    await env.DIRECTORY.exec('DELETE FROM outbox');
  });

  it('defaults release email preference to OFF, toggles cleanly, and enforces X-Expected-Member', async () => {
    const member1 = await signedInAs('alpha.member1');
    const initial = await asked(member1, 'GET', '/api/c/alpha/releases/preference');
    expect(initial.status).toBe(200);
    expect(releasePreferenceSchema.parse(await initial.json())).toEqual({ optedIn: false });

    const invalid = await asked(member1, 'PUT', '/api/c/alpha/releases/preference', {
      optedIn: 'yes',
    });
    expect(invalid.status).toBe(400);

    const extraField = await asked(member1, 'PUT', '/api/c/alpha/releases/preference', {
      optedIn: true,
      extra: true,
    });
    expect(extraField.status).toBe(400);

    const wrongMember = await asked(
      member1,
      'PUT',
      '/api/c/alpha/releases/preference',
      { optedIn: true },
      { 'X-Expected-Member': 'member-demo-alpha.member2' },
    );
    expect(wrongMember.status).toBe(412);

    const enabled = await asked(
      member1,
      'PUT',
      '/api/c/alpha/releases/preference',
      { optedIn: true },
      { 'X-Expected-Member': 'member-demo-alpha.member1' },
    );
    expect(enabled.status).toBe(200);
    expect(releasePreferenceSchema.parse(await enabled.json())).toEqual({ optedIn: true });

    const list = await asked(member1, 'GET', '/api/c/alpha/releases');
    expect(list.status).toBe(200);
    const parsedList = releasesListSchema.parse(await list.json());
    expect(parsedList.optedIn).toBe(true);
    expect(parsedList.canSend).toBe(false);
    expect(parsedList.releases.length).toBeGreaterThanOrEqual(3);
    expect(parsedList.releases.every((r) => r.sent === null)).toBe(true);

    const disabled = await asked(member1, 'PUT', '/api/c/alpha/releases/preference', {
      optedIn: false,
    });
    expect(disabled.status).toBe(200);
    expect(releasePreferenceSchema.parse(await disabled.json())).toEqual({ optedIn: false });
  });

  it('restricts preview and send to leads, validates inputs, and refuses unknown versions', async () => {
    const member1 = await signedInAs('alpha.member1');
    const coordinator = await signedInAs('alpha.coordinator');
    const lead = await signedInAs('alpha.lead');

    for (const actor of [member1, coordinator]) {
      expect((await asked(actor, 'GET', '/api/c/alpha/releases/1.3.0/preview')).status).toBe(403);
      expect(
        (await asked(actor, 'POST', '/api/c/alpha/releases/1.3.0/send', { previewed: true }))
          .status,
      ).toBe(403);
    }

    expect((await asked(lead, 'GET', '/api/c/alpha/releases/99.9.9/preview')).status).toBe(404);
    expect((await asked(lead, 'GET', '/api/c/alpha/releases/not-a-version/preview')).status).toBe(
      404,
    );
    expect(
      (await asked(lead, 'POST', '/api/c/alpha/releases/99.9.9/send', { previewed: true })).status,
    ).toBe(404);

    expect(
      (await asked(lead, 'POST', '/api/c/alpha/releases/1.3.0/send', { previewed: false })).status,
    ).toBe(400);
    expect((await asked(lead, 'POST', '/api/c/alpha/releases/1.3.0/send', {})).status).toBe(400);

    // Zero opted-in members refuses send with 409 noRecipients.
    const emptyPreview = await asked(lead, 'GET', '/api/c/alpha/releases/1.3.0/preview');
    expect(emptyPreview.status).toBe(200);
    expect(releaseEmailPreviewSchema.parse(await emptyPreview.json()).recipientCount).toBe(0);

    const emptySend = await asked(lead, 'POST', '/api/c/alpha/releases/1.3.0/send', {
      previewed: true,
    });
    expect(emptySend.status).toBe(409);
    expect(releaseRefusalSchema.parse(await emptySend.json())).toEqual({ refused: 'noRecipients' });
  });

  it('previews count without leaking emails, skips paused/removed/opted-out/Beta members, audits, and blocks duplicate sends', async () => {
    const alphaLead = await signedInAs('alpha.lead');
    const alphaMember1 = await signedInAs('alpha.member1');
    const alphaMember2 = await signedInAs('alpha.member2');
    const alphaMember3 = await signedInAs('alpha.member3');
    const betaMember1 = await signedInAs('beta.member1');

    // Opt in Alpha member1, member2, member3, and Beta member1. Alpha coordinator & lead stay OFF.
    for (const actor of [alphaMember1, alphaMember2, alphaMember3]) {
      expect(
        (await asked(actor, 'PUT', '/api/c/alpha/releases/preference', { optedIn: true })).status,
      ).toBe(200);
    }
    expect(
      (await asked(betaMember1, 'PUT', '/api/c/beta/releases/preference', { optedIn: true }))
        .status,
    ).toBe(200);

    // Pause member2 and remove member3: only member1 should remain eligible!
    expect(
      (
        await asked(alphaLead, 'PATCH', '/api/c/alpha/people/member-demo-alpha.member2', {
          status: 'paused',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await asked(alphaLead, 'PATCH', '/api/c/alpha/people/member-demo-alpha.member3', {
          status: 'removed',
        })
      ).status,
    ).toBe(200);

    // Verify removed member's opt-in row was cleaned up inside Alpha's store.
    const remainingOptIns = await runInDurableObject(
      env.CHAPTER.getByName('demo-alpha'),
      (_: ChapterStore, { storage }) =>
        storage.sql
          .exec<{ member_id: string }>('SELECT member_id FROM release_note_opt_ins')
          .toArray(),
    );
    expect(remainingOptIns.map((r) => r.member_id)).not.toContain('member-demo-alpha.member3');

    // Preview must show count = 1 and MUST NOT expose any email address.
    const previewRes = await asked(alphaLead, 'GET', '/api/c/alpha/releases/1.3.0/preview');
    expect(previewRes.status).toBe(200);
    const previewText = await previewRes.text();
    expect(previewText).not.toContain('@nucleate.test');
    expect(previewText).not.toContain('alpha.member1');
    const preview = releaseEmailPreviewSchema.parse(JSON.parse(previewText));
    expect(preview.recipientCount).toBe(1);
    expect(preview.subject).toContain('1.3.0');
    expect(preview.bodyText).toContain('What’s new lists each release in plain words.');
    expect(preview.alreadySent).toBeNull();

    // Send release notes after preview.
    const sendRes = await asked(alphaLead, 'POST', '/api/c/alpha/releases/1.3.0/send', {
      previewed: true,
    });
    expect(sendRes.status).toBe(200);
    const sendText = await sendRes.text();
    expect(sendText).not.toContain('@nucleate.test');
    const sent = sendReleaseEmailResultSchema.parse(JSON.parse(sendText));
    expect(sent.deliveredCount).toBe(1);
    expect(sent.sent.version).toBe('1.3.0');
    expect(sent.sent.recipientCount).toBe(1);

    // Outbox contains ONLY Alpha member1's release email (no paused, removed, opted-out, or Beta).
    const inboxRes = await ask('/api/demo/inbox');
    expect(inboxRes.status).toBe(200);
    const inbox = demoInboxSchema.parse(await inboxRes.json());
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      kind: 'release-notes',
      version: '1.3.0',
      to: 'alpha.member1@nucleate.test',
      link: '/alpha/whats-new',
      subject: preview.subject,
    });

    // Audit log records count-only entry with zero member emails.
    const audits = await runInDurableObject(
      env.CHAPTER.getByName('demo-alpha'),
      (_: ChapterStore, { storage }) =>
        storage.sql
          .exec<{ kind: string; detail: string }>(
            "SELECT kind, detail FROM audit_log WHERE kind = 'release-notes-sent'",
          )
          .toArray(),
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]?.detail).not.toContain('@nucleate.test');
    expect(JSON.parse(audits[0]?.detail ?? '{}')).toEqual({ version: '1.3.0', recipientCount: 1 });

    // Settings history endpoint must parse and return the release-notes-sent entry without emails.
    const settingsRes = await asked(alphaLead, 'GET', '/api/c/alpha/settings');
    expect(settingsRes.status).toBe(200);
    const settingsText = await settingsRes.text();
    expect(settingsText).not.toContain('@nucleate.test');
    const settingsData = chapterSettingsSchema.parse(JSON.parse(settingsText));
    expect(settingsData.history).toContainEqual(
      expect.objectContaining({
        kind: 'release-notes-sent',
        version: '1.3.0',
        recipientCount: 1,
      }),
    );

    // Duplicate send is refused with 409 alreadySent.
    const duplicate = await asked(alphaLead, 'POST', '/api/c/alpha/releases/1.3.0/send', {
      previewed: true,
    });
    expect(duplicate.status).toBe(409);
    expect(releaseRefusalSchema.parse(await duplicate.json())).toEqual({ refused: 'alreadySent' });

    // Lead list shows sent status; member list does not disclose send metadata.
    const leadList = releasesListSchema.parse(
      await (await asked(alphaLead, 'GET', '/api/c/alpha/releases')).json(),
    );
    expect(leadList.canSend).toBe(true);
    expect(leadList.releases.find((r) => r.version === '1.3.0')?.sent).toMatchObject({
      version: '1.3.0',
      recipientCount: 1,
    });

    const memberList = releasesListSchema.parse(
      await (await asked(alphaMember1, 'GET', '/api/c/alpha/releases')).json(),
    );
    expect(memberList.canSend).toBe(false);
    expect(memberList.releases.find((r) => r.version === '1.3.0')?.sent).toBeNull();
  });

  it('removes a member’s release_note_opt_ins row when they delete their own account', async () => {
    const alphaLead = await signedInAs('alpha.lead');
    const alphaMember1 = await signedInAs('alpha.member1');

    expect(
      (await asked(alphaMember1, 'PUT', '/api/c/alpha/releases/preference', { optedIn: true }))
        .status,
    ).toBe(200);

    const beforeDelete = releaseEmailPreviewSchema.parse(
      await (await asked(alphaLead, 'GET', '/api/c/alpha/releases/1.3.0/preview')).json(),
    );
    expect(beforeDelete.recipientCount).toBe(1);

    const deleted = await asked(alphaMember1, 'DELETE', '/api/c/alpha/me');
    expect(deleted.status).toBe(200);

    const optIns = await runInDurableObject(
      env.CHAPTER.getByName('demo-alpha'),
      (_: ChapterStore, { storage }) =>
        storage.sql
          .exec<{ member_id: string }>('SELECT member_id FROM release_note_opt_ins')
          .toArray(),
    );
    expect(optIns).toHaveLength(0);

    const afterDelete = releaseEmailPreviewSchema.parse(
      await (await asked(alphaLead, 'GET', '/api/c/alpha/releases/1.3.0/preview')).json(),
    );
    expect(afterDelete.recipientCount).toBe(0);
  });
});
