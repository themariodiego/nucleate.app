import { slackConfigResponseSchema, slackTestResponseSchema } from '@nucleate/shared/slack';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import {
  createExecutionContext,
  runDurableObjectAlarm,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../index';

const origin = 'https://nucleate.test';
const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const json = { 'Content-Type': 'application/json' };
const validWebhook = 'https://hooks.slack.com/services/T0DEMO001/B0DEMO001/DemoSecretToken4567';
const secondWebhook = 'https://hooks.slack.com/services/T0DEMO002/B0DEMO002/ReplacedSecret8901';

async function ask(path: string, init?: RequestInit) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(origin + path, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function signIn(person: string) {
  const res = await ask(`/api/demo/session/${person}`, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(res.status).toBe(204);
  const [cookie = ''] = res.headers.getSetCookie();
  return { Origin: origin, Cookie: cookie.split(';', 1).join() };
}

const send = (
  as: Record<string, string>,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
) =>
  ask(path, {
    method,
    headers: { ...as, ...json, ...extraHeaders },
    body: body === undefined ? null : JSON.stringify(body),
  });

const alphaStore = () => env.CHAPTER.getByName('demo-alpha');

beforeEach(async () => {
  const res = await ask('/api/demo/reset', { method: 'POST', headers: seedToken });
  expect(res.status).toBe(204);
});

describe('Slack updates API (Story 11.4 / NA-72)', () => {
  it('enforces lead-only permissions, chapter isolation, and X-Expected-Member', async () => {
    const lead = await signIn('alpha.lead');
    const coord = await signIn('alpha.coordinator');
    const member = await signIn('alpha.member1');
    const betaLead = await signIn('beta.lead');

    for (const nonLead of [coord, member]) {
      expect((await send(nonLead, 'GET', '/api/c/alpha/slack')).status).toBe(403);
      expect(
        (await send(nonLead, 'PUT', '/api/c/alpha/slack', { webhookUrl: validWebhook })).status,
      ).toBe(403);
      expect((await send(nonLead, 'POST', '/api/c/alpha/slack/test', {})).status).toBe(403);
    }

    // Cross-chapter access returns 404.
    expect((await send(betaLead, 'GET', '/api/c/alpha/slack')).status).toBe(404);
    expect(
      (await send(betaLead, 'PUT', '/api/c/alpha/slack', { webhookUrl: validWebhook })).status,
    ).toBe(404);

    // X-Expected-Member mismatch returns 412.
    expect(
      (
        await send(lead, 'GET', '/api/c/alpha/slack', undefined, {
          'X-Expected-Member': 'member-demo-alpha.member1',
        })
      ).status,
    ).toBe(412);
    expect(
      (
        await send(lead, 'PUT', '/api/c/alpha/slack', {
          webhookUrl: validWebhook,
          expectedMember: 'member-demo-alpha.member1',
        })
      ).status,
    ).toBe(412);
    expect(
      (
        await send(lead, 'POST', '/api/c/alpha/slack/test', {
          expectedMember: 'member-demo-alpha.member1',
        })
      ).status,
    ).toBe(412);
  });

  it('rejects non-Slack, non-HTTPS, IP, credential, port, query, and unknown-field payloads', async () => {
    const lead = await signIn('alpha.lead');
    for (const bad of [
      'http://hooks.slack.com/services/T1/B2/abc',
      'https://evil.example/services/T1/B2/abc',
      'https://127.0.0.1/services/T1/B2/abc',
      'https://localhost/services/T1/B2/abc',
      'https://user:pass@hooks.slack.com/services/T1/B2/abc',
      'https://hooks.slack.com:8443/services/T1/B2/abc',
      'https://hooks.slack.com/services/T1/B2/abc?x=1',
      'https://hooks.slack.com/services/T1/B2/abc#frag',
      'https://hooks.slack.com/services/T1/B2',
    ]) {
      const res = await send(lead, 'PUT', '/api/c/alpha/slack', { webhookUrl: bad });
      expect(res.status, bad).toBe(400);
    }
    // Strict object rejects unknown keys and empty body.
    expect((await send(lead, 'PUT', '/api/c/alpha/slack', {})).status).toBe(400);
    expect(
      (await send(lead, 'PUT', '/api/c/alpha/slack', { webhookUrl: validWebhook, extra: 1 }))
        .status,
    ).toBe(400);
    expect((await send(lead, 'POST', '/api/c/alpha/slack/test', { extra: 1 })).status).toBe(400);
  });

  it('masks saved webhook URLs, supports test posts and disconnect, and audit-logs without secrets', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const lead = await signIn('alpha.lead');

      // Initially unconfigured: test post returns 409 noWebhook.
      const initial = slackConfigResponseSchema.parse(
        await (await send(lead, 'GET', '/api/c/alpha/slack')).json(),
      );
      expect(initial.hasWebhook).toBe(false);
      expect(initial.webhookHint).toBeNull();
      expect((await send(lead, 'POST', '/api/c/alpha/slack/test', {})).status).toBe(409);

      // Save webhook + selective toggles.
      const savedRes = await send(lead, 'PUT', '/api/c/alpha/slack', {
        webhookUrl: validWebhook,
        updates: {
          taskPublished: true,
          taskCompleted: false,
          eventPublished: true,
          playbookPublished: true,
        },
      });
      expect(savedRes.status).toBe(200);
      const rawSaved = await savedRes.text();
      expect(rawSaved).not.toContain('DemoSecretToken4567');
      const saved = slackConfigResponseSchema.parse(JSON.parse(rawSaved));
      expect(saved.hasWebhook).toBe(true);
      expect(saved.webhookHint).toBe('https://hooks.slack.com/services/T0…/B0…/…4567');
      expect(saved.updates.taskCompleted).toBe(false);

      // Send a test post (delivered through outbox adapter, never hitting external fetch).
      const testRes = await send(lead, 'POST', '/api/c/alpha/slack/test', {});
      expect(testRes.status).toBe(200);
      const tested = slackTestResponseSchema.parse(await testRes.json());
      expect(tested.post.kind).toBe('test');
      expect(tested.post.status).toBe('delivered');
      expect(tested.post.text).toContain('Test message from Alpha');
      expect(fetchSpy).not.toHaveBeenCalled();

      // Replace webhook URL without echoing the secret.
      const replaced = slackConfigResponseSchema.parse(
        await (await send(lead, 'PUT', '/api/c/alpha/slack', { webhookUrl: secondWebhook })).json(),
      );
      expect(replaced.webhookHint).toBe('https://hooks.slack.com/services/T0…/B0…/…8901');

      // Disconnect clears the webhook.
      const disconnected = slackConfigResponseSchema.parse(
        await (await send(lead, 'PUT', '/api/c/alpha/slack', { webhookUrl: null })).json(),
      );
      expect(disconnected.hasWebhook).toBe(false);
      expect(disconnected.webhookHint).toBeNull();
      expect((await send(lead, 'POST', '/api/c/alpha/slack/test', {})).status).toBe(409);

      // Audit log records connected, updated, disconnected without any webhook secret.
      const settingsRes = await send(lead, 'GET', '/api/c/alpha/settings');
      const settingsRaw = await settingsRes.text();
      expect(settingsRaw).not.toContain('DemoSecretToken4567');
      expect(settingsRaw).not.toContain('ReplacedSecret8901');
      expect(settingsRaw).not.toContain('hooks.slack.com');
      const settingsData = chapterSettingsSchema.parse(JSON.parse(settingsRaw));
      const slackAudit = settingsData.history.filter(
        (entry): entry is Extract<typeof entry, { kind: 'slack-changed' }> =>
          'kind' in entry && entry.kind === 'slack-changed',
      );
      expect(slackAudit.map((e) => e.action)).toEqual(['disconnected', 'updated', 'connected']);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('posts only enabled allowlisted public chapter updates via alarm and never includes emails', async () => {
    const lead = await signIn('alpha.lead');
    const member = await signIn('alpha.member1');

    // Enable taskPublished, eventPublished, playbookPublished; disable taskCompleted.
    await send(lead, 'PUT', '/api/c/alpha/slack', {
      webhookUrl: validWebhook,
      updates: {
        taskPublished: true,
        taskCompleted: false,
        eventPublished: true,
        playbookPublished: true,
      },
    });

    // Draft and suggestion must NOT enqueue Slack posts.
    expect(
      (
        await send(lead, 'POST', '/api/c/alpha/tasks', {
          title: 'Secret draft task',
          why: '',
          done: '',
          size: 'small',
          teamId: null,
          due: null,
          playbookId: null,
          state: 'draft',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await send(member, 'POST', '/api/c/alpha/tasks', {
          title: 'Unpublished member suggestion',
          why: '',
          done: '',
          size: 'small',
          teamId: null,
          due: null,
          playbookId: null,
          state: 'suggested',
        })
      ).status,
    ).toBe(201);

    // Published board task -> queued and delivered on alarm.
    const pubTaskRes = await send(lead, 'POST', '/api/c/alpha/tasks', {
      title: 'Publish welcome schedule',
      why: 'Helps everyone prepare.',
      done: 'Schedule posted.',
      size: 'medium',
      teamId: null,
      due: null,
      playbookId: null,
      state: 'open',
    });
    expect(pubTaskRes.status).toBe(201);
    const pubTask = await pubTaskRes.json<{ id: string }>();

    // Complete that task while taskCompleted is disabled -> must NOT post completion!
    expect((await send(member, 'POST', `/api/c/alpha/tasks/${pubTask.id}/claim`)).status).toBe(200);
    expect(
      (
        await send(member, 'POST', `/api/c/alpha/tasks/${pubTask.id}/submit`, {
          note: 'Done.',
          links: ['https://example.com/schedule'],
        })
      ).status,
    ).toBe(200);
    expect((await send(lead, 'POST', `/api/c/alpha/tasks/${pubTask.id}/approve`)).status).toBe(200);

    // Publish a playbook -> queued.
    expect(
      (
        await send(lead, 'POST', '/api/c/alpha/playbooks', {
          id: crypto.randomUUID(),
          content: {
            title: 'Speaker onboarding guide',
            category: 'Events',
            purpose: 'Keep speakers informed.',
            body: 'Send brief one week early.',
          },
        })
      ).status,
    ).toBe(200);

    // Publish an event -> queued.
    const eventId = crypto.randomUUID();
    expect(
      (
        await send(lead, 'POST', '/api/c/alpha/event-drafts', {
          expectedMember: 'member-demo-alpha.lead',
          id: eventId,
          title: 'Spring Biotech Mixer',
        })
      ).status,
    ).toBe(204);
    expect(
      (
        await send(lead, 'PUT', `/api/c/alpha/event-drafts/draft-${eventId}`, {
          expectedMember: 'member-demo-alpha.lead',
          base: 0,
          publish: true,
          title: 'Spring Biotech Mixer',
          description: 'Open networking evening.',
          audience: 'Chapter members',
          location: 'Main hall',
          startsAt: '2028-04-15T17:00:00.000Z',
          endsAt: '2028-04-15T19:00:00.000Z',
          capacity: 80,
        })
      ).status,
    ).toBe(204);

    // Flush via DO alarm.
    await runDurableObjectAlarm(alphaStore());

    const after = slackConfigResponseSchema.parse(
      await (await send(lead, 'GET', '/api/c/alpha/slack')).json(),
    );
    expect(after.recentPosts.every((p) => p.status === 'delivered')).toBe(true);
    const texts = after.recentPosts.map((p) => p.text);
    expect(texts).toHaveLength(3);
    expect(texts.join('\n')).toContain('Publish welcome schedule');
    expect(texts.join('\n')).toContain('Speaker onboarding guide');
    expect(texts.join('\n')).toContain('Spring Biotech Mixer');
    expect(texts.join('\n')).not.toContain('Secret draft task');
    expect(texts.join('\n')).not.toContain('Unpublished member suggestion');
    expect(texts.join('\n')).not.toContain('Task completed');
    expect(texts.join('\n')).not.toContain('@nucleate.test');
  });

  it('AC2: never posts 1:1s, season goals, partners, feedback or focus sessions', async () => {
    const lead = await signIn('alpha.lead');
    const member = await signIn('alpha.member1');

    // Enable ALL four public update toggles.
    await send(lead, 'PUT', '/api/c/alpha/slack', {
      webhookUrl: validWebhook,
      updates: {
        taskPublished: true,
        taskCompleted: true,
        eventPublished: true,
        playbookPublished: true,
      },
    });

    // 1. 1:1 + notes + action item + turning action item into a task.
    const oneOnOneId = crypto.randomUUID();
    expect(
      (
        await send(lead, 'POST', '/api/c/alpha/one-on-ones', {
          id: oneOnOneId,
          partnerId: 'member-demo-alpha.member1',
          date: '2027-02-20',
          agenda: 'PRIVATE-1ON1-AGENDA',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await send(lead, 'PATCH', `/api/c/alpha/one-on-ones/${oneOnOneId}`, {
          notes: 'PRIVATE-1ON1-NOTES',
        })
      ).status,
    ).toBe(200);
    const actionId = crypto.randomUUID();
    expect(
      (
        await send(lead, 'POST', `/api/c/alpha/one-on-ones/${oneOnOneId}/action-items`, {
          id: actionId,
          text: 'PRIVATE-1ON1-ACTION',
        })
      ).status,
    ).toBe(200);
    const leadActionTaskRes = await send(
      lead,
      'POST',
      `/api/c/alpha/one-on-ones/${oneOnOneId}/action-items/${actionId}/task`,
      {
        requestId: crypto.randomUUID(),
        title: 'PRIVATE-1ON1-TASK',
        why: 'Private mentoring follow-up.',
        done: 'Completed.',
        size: 'small',
        due: null,
        assigneeId: null,
      },
    );
    expect(leadActionTaskRes.status).toBe(200);
    const leadActionDetail = await leadActionTaskRes.json<{
      oneOnOne: { actionItems: { id: string; task: { id: string } | null }[] };
    }>();
    const leadTaskId =
      leadActionDetail.oneOnOne.actionItems.find((item) => item.id === actionId)?.task?.id ?? '';
    expect(leadTaskId).toBeTruthy();

    // Even if the 1:1 action item is deleted later, completing/approving its task must NEVER post to Slack.
    expect(
      (
        await send(
          lead,
          'DELETE',
          `/api/c/alpha/one-on-ones/${oneOnOneId}/action-items/${actionId}`,
        )
      ).status,
    ).toBe(200);
    expect((await send(member, 'POST', `/api/c/alpha/tasks/${leadTaskId}/claim`)).status).toBe(200);
    expect(
      (
        await send(member, 'POST', `/api/c/alpha/tasks/${leadTaskId}/submit`, {
          note: 'Done privately.',
          links: ['https://example.com/private-1on1'],
        })
      ).status,
    ).toBe(200);
    expect((await send(lead, 'POST', `/api/c/alpha/tasks/${leadTaskId}/approve`)).status).toBe(200);

    // Member-suggested 1:1 action-item task published via changeTask and later approved -> ZERO Slack posts.
    const memberActionId = crypto.randomUUID();
    expect(
      (
        await send(member, 'POST', `/api/c/alpha/one-on-ones/${oneOnOneId}/action-items`, {
          id: memberActionId,
          text: 'PRIVATE-1ON1-MEMBER-ACTION',
        })
      ).status,
    ).toBe(200);
    const memberActionTaskRes = await send(
      member,
      'POST',
      `/api/c/alpha/one-on-ones/${oneOnOneId}/action-items/${memberActionId}/task`,
      {
        requestId: crypto.randomUUID(),
        title: 'PRIVATE-1ON1-SUGGESTED-TASK',
        why: 'Private coaching step.',
        done: 'Reviewed together.',
        size: 'small',
        due: null,
        assigneeId: null,
      },
    );
    expect(memberActionTaskRes.status).toBe(200);
    const memberActionDetail = await memberActionTaskRes.json<{
      oneOnOne: { actionItems: { id: string; task: { id: string } | null }[] };
    }>();
    const memberTaskId =
      memberActionDetail.oneOnOne.actionItems.find((item) => item.id === memberActionId)?.task
        ?.id ?? '';
    expect(memberTaskId).toBeTruthy();
    expect(
      (
        await send(lead, 'PUT', `/api/c/alpha/tasks/${memberTaskId}`, {
          title: 'PRIVATE-1ON1-SUGGESTED-TASK',
          why: 'Private coaching step.',
          done: 'Reviewed together.',
          size: 'small',
          teamId: null,
          due: null,
          playbookId: null,
          state: 'open',
        })
      ).status,
    ).toBe(200);
    expect((await send(member, 'POST', `/api/c/alpha/tasks/${memberTaskId}/claim`)).status).toBe(
      200,
    );
    expect(
      (
        await send(member, 'POST', `/api/c/alpha/tasks/${memberTaskId}/submit`, {
          note: 'Finished coaching step.',
          links: ['https://example.com/private-1on1-suggested'],
        })
      ).status,
    ).toBe(200);
    expect((await send(lead, 'POST', `/api/c/alpha/tasks/${memberTaskId}/approve`)).status).toBe(
      200,
    );

    // 2. Season goals (private + shared with leads) + linked task.
    const privateGoalRes = await send(member, 'POST', '/api/c/alpha/goals', {
      id: crypto.randomUUID(),
      title: 'PRIVATE-GOAL',
      note: 'Private note',
      sharedWithLeads: false,
    });
    expect(privateGoalRes.status).toBe(200);
    const goalId = ((await privateGoalRes.json()) as { goals: { id: string }[] }).goals[0]?.id;
    expect(goalId).toBeTruthy();
    expect(
      (
        await send(member, 'POST', '/api/c/alpha/goals', {
          id: crypto.randomUUID(),
          title: 'SHARED-GOAL',
          note: 'Shared note',
          sharedWithLeads: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await send(member, 'POST', `/api/c/alpha/goals/${goalId}/tasks`, {
          taskId: 'demo-alpha-task-1',
        })
      ).status,
    ).toBe(200);

    // 3. Partners pipeline: partner, contact, contact log, import.
    const partnerRes = await send(lead, 'POST', '/api/c/alpha/partners', {
      requestId: crypto.randomUUID(),
      name: 'PRIVATE-PARTNER-CORP',
      ask: 'Venue sponsorship',
      ownerId: 'member-demo-alpha.lead',
      stage: 'lead',
      contacts: [
        {
          name: 'PRIVATE-CONTACT',
          role: 'VP',
          email: 'vp@example.org',
          source: 'Summit',
        },
      ],
    });
    expect(partnerRes.status).toBe(200);
    const partnerId = (await partnerRes.json<{ partner: { id: string } }>()).partner.id;
    expect(
      (
        await send(lead, 'POST', `/api/c/alpha/partners/${partnerId}/contact-logs`, {
          requestId: crypto.randomUUID(),
          contactDate: '2026-12-11',
          summary: 'PRIVATE-CONTACT-LOG',
        })
      ).status,
    ).toBe(200);

    // 4. App feedback: submit, lead triage, pass to maintainers.
    const fbRes = await send(member, 'POST', '/api/c/alpha/feedback', {
      clientId: crypto.randomUUID(),
      kind: 'problem',
      body: 'PRIVATE-FEEDBACK-BODY',
      page: '/alpha/board',
      appVersion: '0.1.0',
      shareNameWithMaintainers: false,
    });
    expect(fbRes.status).toBe(200);
    const fbId = (await fbRes.json<{ items: { id: string }[] }>()).items[0]?.id ?? '';
    expect(fbId).toBeTruthy();
    expect(
      (
        await send(lead, 'PATCH', `/api/c/alpha/feedback/${fbId}`, {
          status: 'planned',
          reply: 'PRIVATE-FEEDBACK-REPLY',
        })
      ).status,
    ).toBe(200);
    expect((await send(lead, 'POST', `/api/c/alpha/feedback/${fbId}/pass`, {})).status).toBe(200);

    // 5. Focus session.
    expect(
      (
        await send(member, 'POST', '/api/c/alpha/sessions', {
          id: crypto.randomUUID(),
          label: 'PRIVATE-FOCUS-SESSION',
          taskId: null,
          minutes: 25,
        })
      ).status,
    ).toBe(201);

    // Flush alarm and verify ZERO Slack posts were queued or delivered.
    await runDurableObjectAlarm(alphaStore());
    const after = slackConfigResponseSchema.parse(
      await (await send(lead, 'GET', '/api/c/alpha/slack')).json(),
    );
    expect(after.recentPosts).toEqual([]);
  });
});
