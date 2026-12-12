import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { gammaWith, ownPage } from './support/gamma';
import { misfits } from './support/measure';

const { SEED_TOKEN } = readSettings();
const validWebhook = 'https://hooks.slack.com/services/T0DEMO001/B0DEMO001/DemoSecretToken4567';

async function openSlackSection(page: Page, slug: string) {
  await page.goto(`/${slug}/settings`);
  const heading = page.getByRole('heading', { level: 2, name: 'Slack updates' });
  await heading.scrollIntoViewIfNeeded();
  await expect(heading).toBeVisible();
  return page.locator('section', { has: heading });
}

async function flushAlarm(page: Page, slug: string) {
  const res = await page.request.post(`/api/demo/c/${slug}/mail-at`, {
    headers: { ...ownPage(), Authorization: `Bearer ${SEED_TOKEN ?? ''}` },
    data: { at: new Date().toISOString() },
  });
  expect(res.status()).toBe(204);
}

test('AC1: as a lead, I can paste a Slack webhook address, choose which updates to post and send a test', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });

  const section = await openSlackSection(page, gamma.slug);
  const webhookField = section.getByLabel('Slack webhook address');
  const taskPublished = section.getByLabel('New tasks published on the board');
  const taskCompleted = section.getByLabel('Tasks completed');
  const eventPublished = section.getByLabel('New events published');
  const playbookPublished = section.getByLabel('Playbooks published or updated');
  const saveButton = section.getByRole('button', { name: 'Save Slack settings' });
  const testButton = section.getByRole('button', { name: 'Send a test' });

  await test.step('An invalid webhook address is refused with a plain-English error', async () => {
    await webhookField.fill('https://evil.example/services/T1/B2/abc');
    await saveButton.click();
    const error = section.getByRole('alert');
    await error.scrollIntoViewIfNeeded();
    await expect(closeUp(error)).toContainText('hooks.slack.com/services/');
    // Non-HTTPS Slack host is also refused at the API edge.
    const badRes = await page.request.put(`${gamma.at}/slack`, {
      headers: ownPage(),
      data: { webhookUrl: 'http://hooks.slack.com/services/T1/B2/abc' },
    });
    expect(badRes.status()).toBe(400);
  });

  await test.step('The lead pastes a Slack webhook address and chooses which updates to post', async () => {
    await webhookField.fill(validWebhook);
    await taskCompleted.uncheck();
    await expect(taskPublished).toBeChecked();
    await expect(taskCompleted).not.toBeChecked();
    await expect(eventPublished).toBeChecked();
    await expect(playbookPublished).toBeChecked();
    await saveButton.click();
    await expect(page.getByRole('status').getByText('Slack settings saved.')).toBeVisible();
    const connected = section.getByText('Connected', { exact: true });
    await connected.scrollIntoViewIfNeeded();
    await expect(closeUp(connected)).toBeVisible();
    await expect(page.getByRole('list', { name: 'History' })).toContainText(
      'connected Slack updates.',
    );
  });

  await test.step('After reload, only a masked webhook hint is shown and choices stay saved', async () => {
    await page.reload();
    const reloaded = page.locator('section', {
      has: page.getByRole('heading', { level: 2, name: 'Slack updates' }),
    });
    const hint = reloaded.getByText(/hooks\.slack\.com\/services\/T0.*4567/);
    await hint.scrollIntoViewIfNeeded();
    await expect(closeUp(hint)).toBeVisible();
    await expect(reloaded.getByLabel('New tasks published on the board')).toBeChecked();
    await expect(reloaded.getByLabel('Tasks completed')).not.toBeChecked();
    await expect(reloaded.getByLabel('New events published')).toBeChecked();
    await expect(reloaded.getByLabel('Playbooks published or updated')).toBeChecked();

    // The raw secret webhook token never appears in the page or API response.
    const rawHtml = await page.content();
    expect(rawHtml).not.toContain('DemoSecretToken4567');
    const getRes = await gamma.send('GET', `${gamma.at}/slack`);
    const bodyText = await getRes.text();
    expect(bodyText).not.toContain('DemoSecretToken4567');
  });

  await test.step('Sending a test posts a confirmation message to the chapter Slack outbox', async () => {
    await testButton.scrollIntoViewIfNeeded();
    await testButton.click();
    const posts = section.getByRole('list', { name: 'Recent Slack posts' });
    const firstPost = posts.getByRole('listitem').first().locator('p').first();
    await firstPost.scrollIntoViewIfNeeded();
    await expect(closeUp(firstPost)).toContainText('Test message from Gamma');
    await expectNoAccessibilityViolations(page);
  });

  await test.step('A non-lead cannot read, change or test Slack updates', async () => {
    await gamma.signInAs('carl');
    await gamma.send('GET', `${gamma.at}/slack`, undefined, 403);
    await gamma.send('PUT', `${gamma.at}/slack`, { webhookUrl: validWebhook }, 403);
    await gamma.send('POST', `${gamma.at}/slack/test`, {}, 403);
  });

  await test.step('The lead can disconnect Slack and queued updates stop', async () => {
    await gamma.signInAs('greta');
    const back = await openSlackSection(page, gamma.slug);
    await back.getByRole('button', { name: 'Disconnect' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Disconnect Slack' }).click();
    await expect(page.getByRole('status').getByText('Slack disconnected.')).toBeVisible();
    await expect(back.getByRole('button', { name: 'Disconnect' })).toHaveCount(0);
    await expect(back.getByRole('button', { name: 'Save Slack settings' })).toBeFocused();
    const latestHistory = page
      .getByRole('list', { name: 'History' })
      .getByRole('listitem')
      .first()
      .locator('p')
      .first();
    await latestHistory.scrollIntoViewIfNeeded();
    await expect(closeUp(latestHistory)).toContainText('disconnected Slack updates.');
    await gamma.send('POST', `${gamma.at}/slack/test`, {}, 409);
  });
});

test('AC2: posts never include 1:1s, goals, partners or feedback', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'member' });

  // Configure Slack with every public update toggle enabled.
  await gamma.send('PUT', `${gamma.at}/slack`, {
    webhookUrl: validWebhook,
    updates: {
      taskPublished: true,
      taskCompleted: true,
      eventPublished: true,
      playbookPublished: true,
    },
  });

  const meRes = await gamma.send('GET', `${gamma.at}/me`);
  const gretaId = ((await meRes.json()) as { member: { id: string } }).member.id;
  await gamma.signInAs('carl');
  const carlMeRes = await gamma.send('GET', `${gamma.at}/me`);
  const carlId = ((await carlMeRes.json()) as { member: { id: string } }).member.id;
  await gamma.signInAs('greta');

  await test.step('Public task and playbook updates are queued and posted to Slack', async () => {
    await gamma.task({
      title: 'Book demo hall for autumn kickoff',
      why: 'Gives members a clear venue.',
      done: 'Venue booking confirmed.',
      state: 'open',
    });
    await gamma.send(
      'POST',
      `${gamma.at}/playbooks`,
      {
        id: crypto.randomUUID(),
        content: {
          title: 'Autumn speaker checklist',
          category: 'Events',
          purpose: 'Prepare speakers cleanly.',
          body: 'Send schedule one week ahead.',
        },
      },
      200,
    );
    await flushAlarm(page, gamma.slug);
    const section = await openSlackSection(page, gamma.slug);
    const posts = section.getByRole('list', { name: 'Recent Slack posts' });
    const first = posts.getByRole('listitem').first().locator('p').first();
    await first.scrollIntoViewIfNeeded();
    await expect(closeUp(first)).toContainText('Autumn speaker checklist');
    await expect(posts).toContainText('Book demo hall for autumn kickoff');
  });

  await test.step('1:1s, goals, partners, feedback and focus sessions never appear in Slack posts', async () => {
    // 1:1 with agenda, notes and an action item converted to a task.
    const oneOnOneId = crypto.randomUUID();
    await gamma.send(
      'POST',
      `${gamma.at}/one-on-ones`,
      {
        id: oneOnOneId,
        partnerId: carlId,
        date: '2027-03-15',
        agenda: 'PRIVATE-ONE-ON-ONE-AGENDA',
      },
      200,
    );
    await gamma.send('PATCH', `${gamma.at}/one-on-ones/${oneOnOneId}`, {
      notes: 'PRIVATE-ONE-ON-ONE-NOTES',
    });
    const actionItemId = crypto.randomUUID();
    await gamma.send(
      'POST',
      `${gamma.at}/one-on-ones/${oneOnOneId}/action-items`,
      { id: actionItemId, text: 'PRIVATE-ONE-ON-ONE-ACTION' },
      200,
    );
    const leadActionTaskRes = await gamma.send(
      'POST',
      `${gamma.at}/one-on-ones/${oneOnOneId}/action-items/${actionItemId}/task`,
      {
        requestId: crypto.randomUUID(),
        title: 'PRIVATE-ONE-ON-ONE-ACTION-TASK',
        why: 'Confidential follow-up.',
        done: 'Followed up.',
        size: 'small',
        due: null,
        assigneeId: null,
      },
      200,
    );
    const leadActionDetail = (await leadActionTaskRes.json()) as {
      oneOnOne: { actionItems: { id: string; task: { id: string } | null }[] };
    };
    const leadActionTaskId =
      leadActionDetail.oneOnOne.actionItems.find((item) => item.id === actionItemId)?.task?.id ??
      '';
    expect(leadActionTaskId).toBeTruthy();

    // Completing and approving a 1:1 action-item task must never post to Slack.
    await gamma.signInAs('carl');
    await gamma.send('POST', `${gamma.at}/tasks/${leadActionTaskId}/claim`, undefined, 200);
    await gamma.send(
      'POST',
      `${gamma.at}/tasks/${leadActionTaskId}/submit`,
      { note: 'Done privately.', links: ['https://example.com/private-1on1'] },
      200,
    );
    // Member-suggested 1:1 action-item task published via changeTask and approved must also never post.
    const memberActionItemId = crypto.randomUUID();
    await gamma.send(
      'POST',
      `${gamma.at}/one-on-ones/${oneOnOneId}/action-items`,
      { id: memberActionItemId, text: 'PRIVATE-ONE-ON-ONE-MEMBER-ACTION' },
      200,
    );
    const memberActionTaskRes = await gamma.send(
      'POST',
      `${gamma.at}/one-on-ones/${oneOnOneId}/action-items/${memberActionItemId}/task`,
      {
        requestId: crypto.randomUUID(),
        title: 'PRIVATE-ONE-ON-ONE-SUGGESTED-TASK',
        why: 'Confidential coaching follow-up.',
        done: 'Reviewed privately.',
        size: 'small',
        due: null,
        assigneeId: null,
      },
      200,
    );
    const memberActionDetail = (await memberActionTaskRes.json()) as {
      oneOnOne: { actionItems: { id: string; task: { id: string } | null }[] };
    };
    const memberActionTaskId =
      memberActionDetail.oneOnOne.actionItems.find((item) => item.id === memberActionItemId)?.task
        ?.id ?? '';
    expect(memberActionTaskId).toBeTruthy();

    await gamma.signInAs('greta');
    await gamma.send('POST', `${gamma.at}/tasks/${leadActionTaskId}/approve`, undefined, 200);
    await gamma.send(
      'PUT',
      `${gamma.at}/tasks/${memberActionTaskId}`,
      {
        title: 'PRIVATE-ONE-ON-ONE-SUGGESTED-TASK',
        why: 'Confidential coaching follow-up.',
        done: 'Reviewed privately.',
        size: 'small',
        teamId: null,
        due: null,
        playbookId: null,
        state: 'open',
      },
      200,
    );
    await gamma.signInAs('carl');
    await gamma.send('POST', `${gamma.at}/tasks/${memberActionTaskId}/claim`, undefined, 200);
    await gamma.send(
      'POST',
      `${gamma.at}/tasks/${memberActionTaskId}/submit`,
      { note: 'Reviewed.', links: ['https://example.com/private-1on1-suggested'] },
      200,
    );
    await gamma.signInAs('greta');
    await gamma.send('POST', `${gamma.at}/tasks/${memberActionTaskId}/approve`, undefined, 200);

    // Season goals (private and shared with leads).
    await gamma.send(
      'POST',
      `${gamma.at}/goals`,
      {
        id: crypto.randomUUID(),
        title: 'PRIVATE-GOAL-TITLE',
        note: 'PRIVATE-GOAL-NOTE',
        sharedWithLeads: false,
      },
      200,
    );
    await gamma.send(
      'POST',
      `${gamma.at}/goals`,
      {
        id: crypto.randomUUID(),
        title: 'SHARED-GOAL-TITLE',
        note: 'SHARED-GOAL-NOTE',
        sharedWithLeads: true,
      },
      200,
    );

    // Partners pipeline: organisation, contact and contact log.
    const partnerRes = await gamma.send(
      'POST',
      `${gamma.at}/partners`,
      {
        requestId: crypto.randomUUID(),
        name: 'PRIVATE-PARTNER-ORG',
        ask: 'PRIVATE-PARTNER-ASK',
        ownerId: gretaId,
        stage: 'lead',
        contacts: [
          {
            name: 'PRIVATE-CONTACT-NAME',
            role: 'Director',
            email: 'private.contact@example.org',
            source: 'Conference',
          },
        ],
      },
      200,
    );
    const partnerId = ((await partnerRes.json()) as { partner: { id: string } }).partner.id;
    await gamma.send(
      'POST',
      `${gamma.at}/partners/${partnerId}/contact-logs`,
      {
        requestId: crypto.randomUUID(),
        contactDate: '2026-12-11',
        summary: 'PRIVATE-CONTACT-LOG',
      },
      200,
    );

    // Feedback from member and triage reply from lead.
    await gamma.signInAs('carl');
    const fbRes = await gamma.send(
      'POST',
      `${gamma.at}/feedback`,
      {
        clientId: crypto.randomUUID(),
        kind: 'problem',
        body: 'PRIVATE-FEEDBACK-BODY',
        page: `/${gamma.slug}/board`,
        appVersion: '0.1.0',
        shareNameWithMaintainers: false,
      },
      200,
    );
    const feedbackId = ((await fbRes.json()) as { items: { id: string }[] }).items[0]?.id ?? '';

    // Focus session.
    await gamma.send(
      'POST',
      `${gamma.at}/sessions`,
      {
        id: crypto.randomUUID(),
        label: 'PRIVATE-FOCUS-SESSION',
        taskId: null,
        minutes: 25,
      },
      201,
    );

    await gamma.signInAs('greta');
    await gamma.send('PATCH', `${gamma.at}/feedback/${feedbackId}`, {
      status: 'planned',
      reply: 'PRIVATE-FEEDBACK-REPLY',
    });

    // Flush the alarm and verify Slack posts.
    await flushAlarm(page, gamma.slug);
    const slackRes = await gamma.send('GET', `${gamma.at}/slack`);
    const slackData = (await slackRes.json()) as {
      recentPosts: { kind: string; text: string }[];
    };
    const allTexts = slackData.recentPosts.map((p) => p.text).join('\n');
    expect(slackData.recentPosts).toHaveLength(2);
    expect(allTexts).toContain('Book demo hall for autumn kickoff');
    expect(allTexts).toContain('Autumn speaker checklist');
    for (const forbidden of [
      'PRIVATE-ONE-ON-ONE',
      'PRIVATE-GOAL',
      'SHARED-GOAL',
      'PRIVATE-PARTNER',
      'PRIVATE-CONTACT',
      'PRIVATE-FEEDBACK',
      'PRIVATE-FOCUS',
      '@nucleate.test',
    ]) {
      expect(allTexts).not.toContain(forbidden);
    }

    const section = await openSlackSection(page, gamma.slug);
    const privacyNote = section.getByText(/Never includes 1:1s, season goals, partners, feedback/);
    await privacyNote.scrollIntoViewIfNeeded();
    await expect(closeUp(privacyNote)).toBeVisible();
    await expect(
      section.getByRole('list', { name: 'Recent Slack posts' }).getByRole('listitem'),
    ).toHaveCount(2);
    await expectNoAccessibilityViolations(page);
  });
});

test('@phone Slack updates fits cleanly on a phone screen with no misfits', async ({ page }) => {
  const gamma = await gammaWith(page);
  await gamma.send('PUT', `${gamma.at}/slack`, {
    webhookUrl: validWebhook,
    updates: {
      taskPublished: true,
      taskCompleted: true,
      eventPublished: true,
      playbookPublished: true,
    },
  });
  await gamma.send('POST', `${gamma.at}/slack/test`, {});
  const section = await openSlackSection(page, gamma.slug);
  await expect(section.getByText(/hooks\.slack\.com\/services\/T0.*4567/)).toBeVisible();
  await expect(section.getByRole('list', { name: 'Recent Slack posts' })).toContainText(
    'Test message from Gamma',
  );
  expect(await misfits(page)).toEqual([]);
  await expectNoAccessibilityViolations(page);
});
