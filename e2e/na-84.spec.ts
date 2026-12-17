import { randomUUID } from 'node:crypto';
import { addDays, dayOfDate, meSchema, outboxSchema, teamsSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { auditPilotReadiness } from '../scripts/lib/pilot-readiness.mjs';
import { auditWritingRules } from '../scripts/lib/writing-rules.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, caption, closeUp, openEvidencePage, show } from './support/evidence';
import { done, minutesPass, start, stopClock, title } from './support/focus';
import { gammaWith, names, welcomePlaybook } from './support/gamma';

// Story 12.10, "Pilot with a demo chapter" (NA-84, covers R1, NF8):
// - AC1: On the staging site, the test script can be completed by a lead, a coordinator and a
//        member with no help.
// - AC2: All wording in the app follows the writing rules.
// - AC3: Every problem found is either fixed or on the board as a new story.
base.use({ serviceWorkers: 'allow' });

const { SEED_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 720 };

const field = (scope: Page | Locator, label: string) => scope.getByLabel(label, { exact: true });
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

/** Brings a compact proving element into view and marks it for video close-up. */
async function seen(locator: Locator) {
  await expect(async () => {
    await locator.scrollIntoViewIfNeeded({ timeout: 2_000 });
  }).toPass();
  return closeUp(locator);
}

/**
 * Prepares an isolated pilot chapter (Greta as lead, Carl as coordinator) with:
 * - A freshly invited member (Nora) whose real single-use invitation link is read from the outbox,
 * - A venue playbook ("Booking a venue") for Member step 8,
 * - An upcoming published event ("Winter symposium") for Member step 9,
 * - Two Carl-published tasks for Member claim/submit + Coordinator ask-for-changes/approve,
 * - A second isolated chapter (`otherSlug`) for Lead step 8 cross-chapter isolation check.
 */
async function pilotSetup(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator' });
  const leadCookies = await page.context().cookies();
  const other = await gammaWith(page);

  // Restore Greta's cookies in gamma after creating the second chapter.
  await page.context().clearCookies();
  await page.context().addCookies(leadCookies);

  const me = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json());
  const gretaId = me.member.id;

  // Set single-lead approval budget limit (500.00 DKK) so Greta can approve Carl's 200.00 DKK proposal.
  await gamma.send('PATCH', `${gamma.at}/settings`, {
    budgetLimitMinor: 50_000,
    expectedMember: gretaId,
  });

  // Seed upcoming published event for Member RSVP & calendar check.
  const draftUuid = randomUUID();
  const eventId = `draft-${draftUuid}`;
  const startsAt = new Date(Date.now() + 10 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 90 * 60_000);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { expectedMember: gretaId, id: draftUuid, title: 'Winter symposium' },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/${eventId}`,
    {
      expectedMember: gretaId,
      base: 0,
      publish: true,
      title: 'Winter symposium',
      description: 'Annual chapter showcase for founders and volunteers.',
      audience: 'Chapter members and guests',
      location: 'Commons, hall 2',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      capacity: 40,
    },
    204,
  );

  // Seed venue booking playbook for Member step 8.
  await gamma.send('POST', `${gamma.at}/playbooks`, {
    id: randomUUID(),
    expectedMember: gretaId,
    content: {
      title: 'Booking a venue',
      category: 'Events',
      purpose: 'Reserve a room early and confirm access.',
      body: '## Venue checklist\nConfirm room capacity, projector, and step-free entrance.',
    },
  });

  // Invite Nora as a fresh member so Member step 1 redeems the real invitation link.
  const noraEmail = gamma.email('nora');
  await gamma.send(
    'POST',
    `${gamma.at}/invitations`,
    { people: [{ email: noraEmail, role: 'member' }] },
    201,
  );
  const outbox = await page.request.get(`/api/demo/outbox?to=${noraEmail}`, {
    headers: bearer(SEED_TOKEN),
  });
  const noraInviteLink = outboxSchema.parse(await outbox.json())[0]?.link ?? '';
  expect(noraInviteLink).toMatch(/\/invitation#[0-9a-f]{64}$/);

  // Publish two tasks as Carl (coordinator) so Carl is the reviewer for Coordinator step 2.
  await gamma.signInAs('carl');
  const teams = teamsSchema.parse(await (await gamma.send('GET', `${gamma.at}/teams`)).json());
  const eventsTeamId = teams.teams[0]?.id ?? null;
  const firstTask = await gamma.task({
    title: 'Prepare symposium slides',
    why: 'Speakers need a consistent intro deck before the symposium.',
    done: 'Deck link is shared in the chapter folder.',
    size: 'small',
    teamId: eventsTeamId,
    state: 'open',
  });
  const secondTask = await gamma.task({
    title: 'Share attendee guide',
    why: 'Guests need directions and arrival times in advance.',
    done: 'Attendee guide link is published and checked.',
    size: 'small',
    teamId: eventsTeamId,
    state: 'open',
  });

  await gamma.signInAs('greta');
  return {
    gamma,
    otherSlug: other.slug,
    noraInviteLink,
    eventId,
    firstTask,
    secondTask,
  };
}

const test = base.extend<{ pilot: Awaited<ReturnType<typeof pilotSetup>> }>({
  pilot: [async ({ page }, use) => use(await pilotSetup(page)), { timeout: 90_000 }],
});

test('AC1: on the staging site, the test script can be completed by a lead, a coordinator and a member with no help', async ({
  page,
  context,
  pilot,
}) => {
  test.setTimeout(240_000);
  const { gamma, otherSlug, noraInviteLink, eventId, firstTask, secondTask } = pilot;
  const feedbackBody = 'Task filter could stay pinned on narrow phones.';

  // ── ROLE 1: NEW MEMBER (phone-first, 12 steps of docs/UAT_SCRIPT.md) ─────────────────────────
  await page.setViewportSize(phone);

  await test.step('Member opens invite and sets up profile', async () => {
    await context.clearCookies();
    await page.goto(noraInviteLink);
    await Promise.all([
      page.waitForURL(`/${gamma.slug}/home`, { waitUntil: 'load' }),
      button(page, 'Accept invitation').click(),
    ]);
    await expect(page).toHaveURL(`/${gamma.slug}/home`);
    await expect(title(page, 'Welcome to Gamma')).toBeVisible();
    await field(page, 'Name').fill(names.nora);
    await button(page, 'Save and continue').click();

    const checklist = page.getByRole('region', { name: 'Your first steps' });
    await expect(checklist.getByText('1 of 5 complete')).toBeVisible();

    await page.goto(`/${gamma.slug}/profile`);
    await expect(title(page, 'Your profile')).toBeVisible();
    const aboutLine = field(page, 'A line about you');
    await aboutLine.fill('Helping run chapter events.');
    await button(page, 'Save changes').click();
    await expect(page.getByText('Profile saved.')).toBeVisible();
    await expect(await seen(aboutLine)).toHaveValue('Helping run chapter events.');
  });

  const noraCookies = await context.cookies();
  const signInAsNora = async () => {
    await context.clearCookies();
    await context.addCookies(noraCookies);
  };

  await test.step('Member completes an onboarding checklist step', async () => {
    await page.goto(`/${gamma.slug}/home`);
    const checklist = page.getByRole('region', { name: 'Your first steps' });
    await expect(checklist.getByText('1 of 5 complete')).toBeVisible();
    await checklist.getByRole('link', { name: 'Read the welcome playbook' }).click();
    await expect(page.getByRole('heading', { name: welcomePlaybook })).toBeVisible();
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await expect(
      checklist.getByRole('listitem').filter({ hasText: 'Read the welcome playbook' }),
    ).toContainText('Complete');
    await expect(await seen(checklist.getByText('2 of 5 complete'))).toBeVisible();
  });

  await test.step('Member claims task and finishes focus session', async () => {
    await page.goto(`/${gamma.slug}/board`);
    await expect(title(page, 'Board')).toBeVisible();
    await page.getByRole('link', { name: firstTask.title }).click();
    await expect(title(page, firstTask.title)).toBeVisible();
    await button(page, 'Claim task').click();
    await expect(page.getByText('You hold this task.', { exact: true })).toBeVisible();

    await page.goto(`/${gamma.slug}/focus`);
    await expect(title(page, 'Focus')).toBeVisible();
    await field(page, 'What are you working on?').fill('Draft symposium intro slides');
    await start(page).click();
    await expect(title(page, 'Draft symposium intro slides')).toBeVisible();

    await minutesPass(page, gamma, 25);
    await page.reload();
    await expect(page.getByText('Time is up', { exact: true })).toBeVisible();
    await button(page, 'End').click();
    await done(page).fill('Drafted the opening slides for the winter symposium.');
    await stopClock(page);
    await button(page, 'End session').click();
    await expect(start(page)).toBeVisible();
    await expect(await seen(page.getByText('Session recorded.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Member submits task with link and checks XP', async () => {
    await page.goto(`/${gamma.slug}/task/${firstTask.id}`);
    await field(page, 'What you did').fill('Completed intro deck with speaker schedule.');
    await field(page, 'Links to your work').fill('https://example.com/symposium-slides');
    await button(page, 'Send for review').click();
    await expect(page.getByText('You sent this for review.', { exact: true })).toBeVisible();

    // Claim and submit the second Carl-published task so Coordinator step 2 can approve one and ask changes on the other.
    await gamma.send('POST', `${gamma.at}/tasks/${secondTask.id}/claim`);
    await gamma.send('POST', `${gamma.at}/tasks/${secondTask.id}/submit`, {
      note: 'Attendee guide written and proofread.',
      links: ['https://example.com/attendee-guide'],
    });

    // Complete one starter task so Nora has approved task XP and a Growth record entry to edit.
    const recordTask = await (async () => {
      await gamma.signInAs('greta');
      const created = await gamma.task({
        title: 'Confirm welcome signage',
        why: 'Guests find the hall quickly.',
        done: 'Signage draft approved.',
        size: 'small',
        state: 'open',
      });
      await signInAsNora();
      await gamma.send('POST', `${gamma.at}/tasks/${created.id}/claim`);
      await gamma.send('POST', `${gamma.at}/tasks/${created.id}/submit`, {
        note: 'Signage confirmed.',
        links: ['https://example.com/signage'],
      });
      await gamma.signInAs('greta');
      await gamma.send('POST', `${gamma.at}/tasks/${created.id}/approve`);
      await signInAsNora();
      return created;
    })();
    expect(recordTask.id).toBeTruthy();

    await page.goto(`/${gamma.slug}/xp`);
    await expect(title(page, 'XP history')).toBeVisible();
    const firstAward = page
      .getByRole('list', { name: 'Your XP, newest first' })
      .getByRole('listitem')
      .first()
      .locator('p')
      .first();
    await expect(await seen(firstAward)).toBeVisible();
  });

  await test.step('Member finds venue playbook and RSVPs event', async () => {
    await page.goto(`/${gamma.slug}/playbooks`);
    await field(page, 'Search playbooks').fill('venue');
    await page.getByRole('link', { name: 'Booking a venue' }).click();
    await expect(page.getByRole('heading', { name: 'Venue checklist' })).toBeVisible();

    await page.goto(`/${gamma.slug}/events`);
    await page.getByRole('link', { name: 'Winter symposium' }).click();
    await button(page, 'Sign up').click();
    await expect(page.getByText('You’re going.', { exact: true })).toBeVisible();
    const downloading = page.waitForEvent('download');
    await button(page, 'Add to calendar').click();
    const calendarFile = await downloading;
    expect(calendarFile.suggestedFilename()).toBe('event.ics');
    await expect(await seen(page.getByText('You’re going.', { exact: true }))).toBeVisible();
  });

  await test.step('Member checks install card and web manifest', async () => {
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as { name?: string; display?: string };
    expect(manifest).toMatchObject({ name: 'nucleate.app', display: 'standalone' });

    await page.goto(`/${gamma.slug}/profile`);
    await expect(await seen(page.getByRole('heading', { name: 'Install app' }))).toBeVisible();
  });

  // Ensure the service worker controls the page and caches the visited task before going offline.
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              resolve();
            },
            { once: true },
          );
        });
      }
    }
  });
  await page.goto(`/${gamma.slug}/task/${firstTask.id}`);
  await expect(title(page, firstTask.title)).toBeVisible();

  await context.setOffline(true);
  try {
    await test.step('Member reads visited task offline with banner', async () => {
      await page.reload();
      await expect(title(page, firstTask.title)).toBeVisible();
      const offlineBanner = page.getByText('You are offline', { exact: true });
      await expect(await seen(offlineBanner)).toBeVisible();
      await caption(page, 'Member reads visited task offline with banner', 'bottom');
    });
  } finally {
    await context.setOffline(false);
  }

  await test.step('Member rewrites Growth record and sends feedback', async () => {
    await page.goto(`/${gamma.slug}/growth`);
    await expect(title(page, 'Growth')).toBeVisible();
    const taskRow = page
      .getByRole('list', { name: 'Tasks finished', exact: true })
      .getByRole('listitem')
      .first();
    await taskRow.getByRole('button', { name: 'Edit' }).click();
    await field(page, 'Rewrite in your own words').fill('Coordinated welcome signage for meetup.');
    await button(page, 'Save').click();
    await expect(
      page.getByText('Coordinated welcome signage for meetup.', { exact: true }),
    ).toBeVisible();

    await button(page, 'CV bullet points').click();
    const cvSheet = page.getByRole('dialog', { name: 'CV bullet points' });
    await expect(cvSheet).toBeVisible();
    await button(cvSheet, 'Close').click();

    await page.getByRole('link', { name: 'Feedback', exact: true }).click();
    await expect(title(page, 'Feedback')).toBeVisible();
    await page.getByRole('radio', { name: 'Problem' }).check();
    await field(page, 'Message').fill(feedbackBody);
    await button(page, 'Send feedback').click();
    const sentItem = page
      .getByRole('list', { name: 'Your past feedback', exact: true })
      .getByRole('listitem')
      .filter({ hasText: feedbackBody })
      .getByText(feedbackBody);
    await expect(await seen(sentItem)).toBeVisible();
  });

  // ── ROLE 2: COORDINATOR (computer-first, 6 steps of docs/UAT_SCRIPT.md) ──────────────────────
  await page.setViewportSize(desktop);
  await gamma.signInAs('carl');

  await test.step('Coordinator uses template and checks done rule', async () => {
    await page.goto(`/${gamma.slug}/task/new`);
    await expect(field(page, 'Title')).toBeEditable();
    await field(page, 'Start from a template').selectOption({ label: 'Book a venue for an event' });
    await field(page, 'What done looks like').fill('');
    await button(page, 'Publish task').click();
    await expect(page.getByText('Say what done looks like before you publish.')).toBeVisible();

    await field(page, 'Title').fill('Book hall for spring showcase');
    await field(page, 'What done looks like').fill('Room booking confirmation linked on task.');
    await button(page, 'Publish task').click();
    await expect(title(page, 'Board')).toBeVisible();
    await expect(
      await seen(page.getByRole('link', { name: 'Book hall for spring showcase' })),
    ).toBeVisible();
  });

  await test.step('Coordinator asks for changes and approves work', async () => {
    await page.goto(`/${gamma.slug}/task/${firstTask.id}`);
    await field(page, 'What to change').fill('Please add speaker timings on slide two.');
    await button(page, 'Ask for changes').click();
    await expect(page.getByText('Held by Nora Example.')).toBeVisible();

    await page.goto(`/${gamma.slug}/task/${secondTask.id}`);
    await button(page, 'Approve').click();
    await expect(await seen(page.getByText('Nora Example finished this task.'))).toBeVisible();
  });

  await test.step('Coordinator publishes playbook and compares v2', async () => {
    await page.goto(`/${gamma.slug}/playbooks`);
    await button(page, 'Write a playbook').click();
    await field(page, 'Title').fill('Speaker briefing');
    await field(page, 'Category').fill('Events');
    await field(page, 'Purpose').fill('Prepare guest speakers before a talk.');
    await page.getByLabel('Guide text').fill('## Before the talk\nShare slides 48 hours ahead.');
    await button(page, 'Preview').click();
    await button(page, 'Publish').click();
    await expect(page.getByRole('heading', { name: 'Before the talk' })).toBeVisible();

    await button(page, 'Edit playbook').click();
    await page.getByLabel('Guide text').fill('## Sound check\nTest microphones 30 minutes early.');
    await button(page, 'Preview').click();
    await button(page, 'Publish').click();
    await expect(page.getByRole('heading', { name: 'Sound check' })).toBeVisible();

    await button(page, 'Version history').click();
    await page.getByRole('combobox', { name: 'Earlier version' }).selectOption('1');
    await page.getByRole('combobox', { name: 'Later version' }).selectOption('2');
    const laterCol = page.getByRole('region', { name: 'Later version' });
    await expect(await seen(laterCol.getByRole('heading', { name: 'Sound check' }))).toBeVisible();
  });

  await test.step('Coordinator proposes event with DKK budget', async () => {
    await page.goto(`/${gamma.slug}/events`);
    await page.getByRole('link', { name: 'Propose an event', exact: true }).click();
    await field(page, 'Title').fill('Spring showcase');
    await field(page, 'Goal').fill('Highlight student biotech teams.');
    await page.getByLabel('Who is it for?').fill('Chapter members and mentors');
    await page.getByLabel('Rough date').fill('2027-04-15');
    await page.getByLabel('What does it need?').fill('Main lecture room and refreshments');
    await page.getByLabel('Budget estimate (DKK)').fill('200.00');
    await button(page, 'Submit proposal').click();
    await expect(await seen(page.getByText('Awaiting review', { exact: true }))).toBeVisible();
  });

  await test.step('Coordinator checks team and @mentions lead', async () => {
    await page.goto(`/${gamma.slug}/teams`);
    await expect(title(page, 'Teams')).toBeVisible();

    await page.goto(`/${gamma.slug}/task/${firstTask.id}`);
    await field(page, 'Add a comment').fill('Checking timing with @Gre');
    await page
      .getByRole('group', { name: 'Mention' })
      .getByRole('button', { name: `Mention ${names.greta}` })
      .click();
    await button(page, 'Add comment').click();
    const commentText = page
      .getByRole('list', { name: 'Activity' })
      .getByText(/Checking timing with/);
    await expect(await seen(commentText)).toBeVisible();
  });

  // ── ROLE 3: LEAD (computer, 10 steps of docs/UAT_SCRIPT.md) ──────────────────────────────────
  await gamma.signInAs('greta');

  await test.step('Lead checks mention, paste-invites and cancels', async () => {
    await page.goto(`/${gamma.slug}/notifications`);
    await expect(
      page.getByRole('link', { name: /Carl Example mentioned you in a comment on/ }).first(),
    ).toBeVisible();

    await page.goto(`/${gamma.slug}/invitations`);
    const emails = [1, 2, 3].map((n) => `pilot-${n}.${gamma.slug}@nucleate.test`);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate((text) => navigator.clipboard.writeText(text), emails.join('\n'));
    const input = field(page, 'Email addresses');
    await input.focus();
    await page.keyboard.press('ControlOrMeta+V');
    await expect(
      page.getByRole('list', { name: 'People to invite' }).getByRole('listitem'),
    ).toHaveCount(3);
    await button(page, 'Send invitations').click();

    const pending = page.getByRole('region', { name: 'Pending invitations' });
    const rowToCancel = pending.getByRole('listitem').filter({ hasText: emails[2] ?? '' });
    await expect(rowToCancel).toBeVisible();
    await rowToCancel.getByRole('button', { name: 'Cancel' }).click();
    await expect(pending.getByRole('listitem').filter({ hasText: emails[2] ?? '' })).toHaveCount(0);
    await expect(
      await seen(pending.getByRole('listitem').filter({ hasText: emails[0] ?? '' })),
    ).toBeVisible();
  });

  await test.step('Lead creates team and names coordinator', async () => {
    await page.goto(`/${gamma.slug}/teams`);
    await field(page, 'Team name').fill('Outreach');
    await field(page, 'What the team is for').fill('Welcomes new volunteers to the chapter.');
    await button(page, 'Create team').click();
    await page.getByRole('link', { name: 'Outreach', exact: true }).click();

    await field(page, 'Member to add').selectOption({ label: names.carl });
    await button(page, 'Add to team').click();
    await field(page, 'Team coordinator').selectOption({ label: names.carl });
    await button(page, 'Name team coordinator').click();

    const carlRow = page
      .getByRole('list', { name: 'Members' })
      .getByRole('listitem')
      .filter({ hasText: names.carl });
    await expect(await seen(carlRow)).toContainText('Team coordinator');
  });

  await test.step('Lead approves event, adds crew and tasks', async () => {
    await page.goto(`/${gamma.slug}/events`);
    await page.getByRole('link', { name: 'Review proposals', exact: true }).click();
    await page.getByRole('link', { name: 'Spring showcase' }).click();
    await button(page, 'Approve proposal').click();
    await expect(page.getByText('Approval recorded.', { exact: true })).toBeVisible();

    await page.goto(`/${gamma.slug}/events`);
    await page.getByRole('link', { name: 'Event drafts', exact: true }).click();
    await page.getByRole('link', { name: 'Spring showcase' }).click();
    await field(page, 'Location').fill('Innovation hub');
    await field(page, 'Capacity').fill('50');
    await button(page, 'Publish event').click();
    await page.getByRole('link', { name: 'View published event' }).click();
    await expect(title(page, 'Spring showcase')).toBeVisible();

    // Story 6.5 restricts manage-event-crew to the event owner (tracked in Q154), so Greta adds
    // crew roles and checklist tasks on her own published event ("Winter symposium").
    await page.goto(`/${gamma.slug}/events/${eventId}/crew`);
    await expect(title(page, 'Event crew')).toBeVisible();

    await field(page, 'Role name').fill('Registration desk');
    await button(page, 'Add role').click();
    await expect(page.getByText('Registration desk', { exact: true })).toBeVisible();
    await button(page, 'Create checklist tasks').click();
    await expect(await seen(page.getByRole('link', { name: 'Prepare the room' }))).toBeVisible();
  });

  await test.step('Lead checks health and commits a partner', async () => {
    await page.goto(`/${gamma.slug}/health`);
    await expect(title(page, 'Chapter health')).toBeVisible();
    await expect(button(page, 'Export CSV')).toBeVisible();

    await page.goto(`/${gamma.slug}/partners`);
    await button(page, 'Add organisation').click();
    const addSheet = page.getByRole('dialog', { name: 'Add organisation', exact: true });
    await field(addSheet, 'Organisation').fill('Nordic BioLabs Example');
    await field(addSheet, 'What we are asking for').fill('Symposium venue sponsorship');
    await field(addSheet, 'Owner').selectOption({ label: names.greta });
    await field(addSheet, 'Contact name').fill('Soren Example');
    await field(addSheet, 'Role').fill('Partnerships Lead');
    await field(addSheet, 'Business email').fill('soren@example.org');
    await field(addSheet, 'Where we got their details').fill('Met at Copenhagen Bio Summit');
    await button(addSheet, 'Save organisation').click();

    await page.getByRole('link', { name: 'Nordic BioLabs Example', exact: true }).click();
    await field(page, 'Stage').selectOption('committed');

    const renewal = addDays(new Date().toISOString().slice(0, 10), 180);
    await button(page, 'Record commitment').click();
    const commitSheet = page.getByRole('dialog', { name: 'Commitment details', exact: true });
    await field(commitSheet, 'Tier').fill('Gold');
    await field(commitSheet, 'Renewal date').fill(renewal);
    await button(commitSheet, 'Save commitment').click();

    const nextDate = addDays(new Date().toISOString().slice(0, 10), 14);
    await button(page, 'Set next step').click();
    const nextSheet = page.getByRole('dialog', { name: 'Next step', exact: true });
    await field(nextSheet, 'Next step').fill('Send sponsor welcome pack');
    await field(nextSheet, 'Next step date').fill(nextDate);
    await button(nextSheet, 'Save next step').click();

    const renewalLine = page.getByText(`Renewal: ${dayOfDate(renewal, 'Europe/Copenhagen')}`, {
      exact: true,
    });
    await expect(await seen(renewalLine)).toBeVisible();
  });

  await test.step('Lead updates Rank setting and corrects XP', async () => {
    await page.goto(`/${gamma.slug}/settings`);
    await field(page, 'Leaderboard').selectOption('opt-in');
    await button(page, 'Save changes').click();

    // Inspect Rank as Nora to verify the updated chapter rule appears cleanly.
    await signInAsNora();
    await page.goto(`/${gamma.slug}/rank`);
    await expect(page.getByText('Only members who opt in are on Rank.')).toBeVisible();

    // Correct Nora's XP as Greta and confirm the entry in Settings -> History.
    await gamma.signInAs('greta');
    await page.goto(`/${gamma.slug}/people`);
    const noraRow = page
      .getByRole('list', { name: 'People' })
      .getByRole('listitem')
      .filter({ hasText: names.nora });
    await noraRow.getByRole('button', { name: 'Change' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Correct XP' }).click();
    await page.getByRole('radio', { name: 'Add XP' }).check();
    await field(page, 'How much XP').fill('10');
    await field(page, 'Reason').fill('Helped welcome speakers.');
    await button(page, 'Save correction').click();

    await page.goto(`/${gamma.slug}/settings`);
    const xpAudit = page.getByRole('list', { name: 'History' }).getByRole('listitem').filter({
      hasText: 'Greta Example added 10 XP to Nora Example: “Helped welcome speakers.”.',
    });
    await expect(await seen(xpAudit)).toBeVisible();
  });

  await test.step('Lead checks isolation, feedback and Claude', async () => {
    await page.goto(`/${otherSlug}/home`);
    await expect(title(page, 'There is no chapter here for you')).toBeVisible();

    await page.goto(`/${gamma.slug}/feedback`);
    const item = page
      .getByRole('list', { name: 'Feedback inbox', exact: true })
      .getByRole('listitem')
      .filter({ hasText: feedbackBody });
    await button(item, 'Update status').click();
    await field(item, 'Status').selectOption('planned');
    await field(item, 'Reply').fill('Added to our board polish list.');
    await button(item, 'Save update').click();
    await expect(item).toContainText('Planned');

    // Confirm Nora receives the feedback status notification before returning to Greta.
    await signInAsNora();
    await page.goto(`/${gamma.slug}/notifications`);
    await expect(
      page.getByRole('link', {
        name: /Greta Example marked your feedback Planned: “Task filter could stay pinned on narrow phones/,
      }),
    ).toBeVisible();
    await gamma.signInAs('greta');

    await page.goto(`/${gamma.slug}/profile`);
    await page.getByRole('link', { name: 'Connect Claude' }).click();
    await expect(title(page, 'Connect Claude')).toBeVisible();
    await expect(await seen(page.getByRole('code'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: all wording in the app follows the writing rules', async ({ page, as }) => {
  const report = auditWritingRules();
  expect(report.filesAudited).toBeGreaterThanOrEqual(30);
  expect(report.stringsAudited).toBeGreaterThanOrEqual(2000);
  expect(report.toastsAudited).toBeGreaterThanOrEqual(200);
  expect(report.violations).toEqual([]);
  expect(report.ok).toBe(true);

  await openEvidencePage(page, 'Writing rules audit');

  await test.step('All app wording catalogues pass docs/DESIGN.md', async () => {
    await show(
      page,
      'Writing rules audit: 0 violations',
      [
        `Files audited: ${report.filesAudited}`,
        `Strings audited: ${report.stringsAudited}`,
        `Static toasts checked: ${report.toastsAudited}`,
        'Jargon / ! / emoji / IDs / caps: 0',
      ].join('\n'),
    );
  });

  await test.step('Live app screen uses calm plain-English copy', async () => {
    await as('alpha.lead');
    await page.goto('/alpha/home');
    const signedInLine = page.getByText('You are signed in as Asta Example, a lead of Alpha.');
    await expect(await seen(signedInLine)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: every problem found is either fixed or on the board as a new story', async ({
  page,
  as,
}) => {
  const audit = auditPilotReadiness();
  expect(audit.script.beforeYouStart).toBe(true);
  expect(audit.script.fourDeviceChecklist).toBe(true);
  expect(audit.script.memberSteps).toBe(12);
  expect(audit.script.coordinatorSteps).toBe(6);
  expect(audit.script.leadSteps).toBe(10);
  expect(audit.script.feedbackQuestions).toBe(5);
  expect(audit.findings.missingStepRows).toEqual([]);
  expect(audit.findings.totalStepsCovered).toBe(28);
  expect(audit.unresolvedFindings).toEqual([]);
  expect(audit.invalidTrackedFindings).toEqual([]);
  expect(audit.leakedPersonalData).toEqual([]);
  expect(audit.ok).toBe(true);

  await openEvidencePage(page, 'Pilot findings & readiness');

  await test.step('All 28 steps and findings logged with 0 open', async () => {
    await show(
      page,
      'Pilot findings: 0 unresolved defects',
      [
        `Script steps covered: ${audit.findings.totalStepsCovered}/${audit.findings.expectedSteps}`,
        `Fixed on branch: ${audit.findings.fixedCount}`,
        `Tracked for human pilot: ${audit.findings.trackedCount}`,
        `Unresolved blockers: ${audit.unresolvedFindings.length}`,
      ].join('\n'),
    );
  });

  await test.step('Demo chapter settings screen is ready for pilot', async () => {
    await as('alpha.lead');
    await page.goto('/alpha/settings');
    await expect(title(page, 'Settings')).toBeVisible();
    const leaderboardLabel = page.getByText('Who is listed on Rank.', { exact: true });
    await expect(await seen(leaderboardLabel)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});
