import { randomUUID } from 'node:crypto';
import {
  accents,
  feedSchema,
  meSchema,
  notificationsSchema,
  playbooksSchema,
  teamsSchema,
} from '@nucleate/shared';
import { focusSchema } from '@nucleate/shared/focus';
import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test as base } from './support/evidence';
import { button, started, stopClock, title } from './support/focus';
import { gammaWith } from './support/gamma';
import { contrast, focusRingOf } from './support/measure';

// Story 12.6 (NA-80), "Use every screen with a keyboard and a screen reader" (covers NF3):
// AC1: Every screen passes the automated accessibility check and can be used with a keyboard alone.
// AC2: Text and controls meet the contrast rules, including on tinted backgrounds.
// AC3: Movement stops when my device asks for reduced motion.

/**
 * Every user-facing route pattern registered in `apps/web/src/app.tsx`.
 * `scripts/lib/a11y-audit.test.mjs` verifies this list stays 1:1 with `app.tsx` so no new screen
 * can land without automated WCAG 2.2 AA coverage.
 */
export const auditedRoutes = [
  '/',
  '/authorize',
  '/invitation',
  '/privacy',
  '/settings/unsubscribe',
  '/sign-in',
  '/$chapter/board',
  '/$chapter/events',
  '/$chapter/events/$id',
  '/$chapter/events/$id/crew',
  '/$chapter/events/drafts/{-$id}',
  '/$chapter/events/proposals',
  '/$chapter/events/proposals/$id',
  '/$chapter/events/proposals/new',
  '/$chapter/events/review/{-$id}',
  '/$chapter/feedback',
  '/$chapter/focus',
  '/$chapter/growth',
  '/$chapter/growth/goals',
  '/$chapter/growth/one-on-ones',
  '/$chapter/growth/one-on-ones/$id',
  '/$chapter/growth/opportunities',
  '/$chapter/growth/shared/$id',
  '/$chapter/health',
  '/$chapter/home',
  '/$chapter/invitations',
  '/$chapter/notifications',
  '/$chapter/notifications/$id',
  '/$chapter/onboarding',
  '/$chapter/partners',
  '/$chapter/partners/$id',
  '/$chapter/people',
  '/$chapter/people/$id',
  '/$chapter/people/$id/xp',
  '/$chapter/perks',
  '/$chapter/perks/new',
  '/$chapter/playbooks',
  '/$chapter/playbooks/$id',
  '/$chapter/playbooks/$id/edit',
  '/$chapter/playbooks/$id/history',
  '/$chapter/playbooks/new',
  '/$chapter/profile',
  '/$chapter/profile/claude',
  '/$chapter/publications/$id',
  '/$chapter/rank',
  '/$chapter/search',
  '/$chapter/seasons/new',
  '/$chapter/session',
  '/$chapter/settings',
  '/$chapter/settings/import',
  '/$chapter/task/$id',
  '/$chapter/task/new',
  '/$chapter/teams',
  '/$chapter/teams/$team',
  '/$chapter/week',
  '/$chapter/whats-new',
  '/$chapter/xp',
] as const;

type AuditedRoute = (typeof auditedRoutes)[number];

const { SEED_TOKEN } = readSettings();

const ac1PublicRoutes: readonly AuditedRoute[] = [
  '/',
  '/authorize',
  '/invitation',
  '/settings/unsubscribe',
  '/sign-in',
  '/privacy',
];

const ac1CoreChapterRoutes: readonly AuditedRoute[] = [
  '/$chapter/board',
  '/$chapter/task/$id',
  '/$chapter/events',
  '/$chapter/rank',
  '/$chapter/settings',
  '/$chapter/session',
  '/$chapter/home',
];

const remainingWorkspaceAndEventRoutes: readonly AuditedRoute[] = [
  '/$chapter/task/new',
  '/$chapter/playbooks',
  '/$chapter/playbooks/new',
  '/$chapter/playbooks/$id',
  '/$chapter/playbooks/$id/edit',
  '/$chapter/playbooks/$id/history',
  '/$chapter/onboarding',
  '/$chapter/notifications',
  '/$chapter/notifications/$id',
  '/$chapter/publications/$id',
  '/$chapter/events/$id',
  '/$chapter/events/$id/crew',
  '/$chapter/events/drafts/{-$id}',
  '/$chapter/events/proposals',
  '/$chapter/events/proposals/new',
  '/$chapter/events/proposals/$id',
  '/$chapter/events/review/{-$id}',
  '/$chapter/focus',
  '/$chapter/week',
  '/$chapter/seasons/new',
  '/$chapter/perks',
  '/$chapter/perks/new',
  '/$chapter/search',
  '/$chapter/xp',
];

const remainingGrowthAndAdminRoutes: readonly AuditedRoute[] = [
  '/$chapter/growth',
  '/$chapter/growth/goals',
  '/$chapter/growth/one-on-ones',
  '/$chapter/growth/one-on-ones/$id',
  '/$chapter/growth/opportunities',
  '/$chapter/growth/shared/$id',
  '/$chapter/feedback',
  '/$chapter/health',
  '/$chapter/partners',
  '/$chapter/partners/$id',
  '/$chapter/people',
  '/$chapter/people/$id',
  '/$chapter/people/$id/xp',
  '/$chapter/teams',
  '/$chapter/teams/$team',
  '/$chapter/invitations',
  '/$chapter/settings/import',
  '/$chapter/profile',
  '/$chapter/profile/claude',
  '/$chapter/whats-new',
];

const allAuditedRouteGroups: readonly AuditedRoute[] = [
  ...ac1PublicRoutes,
  ...ac1CoreChapterRoutes,
  ...remainingWorkspaceAndEventRoutes,
  ...remainingGrowthAndAdminRoutes,
];

/** Verifies at runtime that the route groups partition `auditedRoutes` 1:1 with no omissions or duplicates. */
function expectCompleteRoutePartition(): void {
  expect(new Set(allAuditedRouteGroups).size, 'No duplicate routes across audit groups').toBe(
    allAuditedRouteGroups.length,
  );
  expect(
    [...allAuditedRouteGroups].sort(),
    'Union of audited route groups matches auditedRoutes 1:1',
  ).toEqual([...auditedRoutes].sort());
}

/** Lets days pass in Gamma through the local app's time helper (`POST /api/demo/c/:chapter/days-pass`). */
async function daysPass(
  page: Page,
  gamma: Awaited<ReturnType<typeof gammaWith>>,
  days: number,
): Promise<void> {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: { Authorization: `Bearer ${SEED_TOKEN ?? ''}` },
    data: { days },
  });
  expect(sent.status(), `${days} days pass`).toBe(204);
}

interface AuditChapter {
  gamma: Awaited<ReturnType<typeof gammaWith>>;
  gretaId: string;
  noraId: string;
  teamId: string;
  openTaskId: string;
  playbookId: string;
  eventId: string;
  draftEventId: string;
  proposalId: string;
  publicationId: string;
  notificationId: string;
  partnerId: string;
  oneOnOneId: string;
}

async function seedAuditChapter(page: Page): Promise<AuditChapter> {
  const gamma = await gammaWith(page, { carl: 'lead', nora: 'member' });

  const myId = async (who: 'greta' | 'carl' | 'nora') => {
    await gamma.signInAs(who);
    return meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member.id;
  };
  const gretaId = await myId('greta');
  const noraId = await myId('nora');

  // Nora shares her contribution record with Greta so `/growth/shared/$id` renders a real record.
  await gamma.signInAs('nora');
  const shareRes = await page.request.fetch(`${gamma.at}/record/shares/${gretaId}`, {
    method: 'PUT',
    headers: {
      Origin: base.info().project.use.baseURL ?? '',
      'X-Expected-Member': noraId,
    },
    data: { shared: true },
  });
  expect(shareRes.status(), 'share record with lead').toBe(200);

  await gamma.signInAs('greta');
  const teams = teamsSchema.parse(await (await gamma.send('GET', `${gamma.at}/teams`)).json());
  const teamId = teams.teams[0]?.id ?? '';
  expect(teamId).toBeTruthy();

  const playbooks = playbooksSchema.parse(
    await (await gamma.send('GET', `${gamma.at}/playbooks`)).json(),
  );
  const playbookId = playbooks[0]?.id ?? '';
  expect(playbookId).toBeTruthy();

  // Open task with rich tinted "What done looks like" content for AC1, AC2 and AC3.
  const openTask = await gamma.task({
    title: 'Prepare lab safety checklist',
    why: 'Every volunteer needs clear lab orientation before hosting visitors.',
    done: 'Checklist is reviewed with leads and posted in the welcome guide.',
    state: 'open',
    size: 'medium',
  });

  // Finished task for Greta (approved by Carl) so Greta has XP, a Rank own-row, and a notification.
  const finishedTask = await gamma.task({
    title: 'Draft welcome slides',
    why: 'New members see chapter goals during orientation.',
    done: 'Slides shared with leads and ready for the kickoff.',
    state: 'open',
    size: 'medium',
  });
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/claim`);
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/submit`, {
    note: 'Welcome slides drafted for orientation.',
    links: ['https://example.com/welcome-slides'],
  });
  await gamma.signInAs('carl');
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/approve`);

  // Greta creates a published event, a draft event, a proposal, a 1:1, and a partner.
  await gamma.signInAs('greta');
  const publishedUuid = randomUUID();
  const eventId = `draft-${publishedUuid}`;
  const startsAt = new Date(Date.now() + 7 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 90 * 60_000);
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { expectedMember: gretaId, id: publishedUuid, title: 'Autumn biotech mixer' },
    204,
  );
  await gamma.send(
    'PUT',
    `${gamma.at}/event-drafts/${eventId}`,
    {
      expectedMember: gretaId,
      base: 0,
      publish: true,
      title: 'Autumn biotech mixer',
      description: 'Meet volunteers and researchers across the chapter.',
      audience: 'Chapter members and guests',
      location: 'Commons Hall',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      capacity: 40,
    },
    204,
  );

  const draftUuid = randomUUID();
  const draftEventId = `draft-${draftUuid}`;
  await gamma.send(
    'POST',
    `${gamma.at}/event-drafts`,
    { expectedMember: gretaId, id: draftUuid, title: 'Winter workshop draft' },
    204,
  );

  const proposalId = randomUUID();
  await gamma.send(
    'POST',
    `${gamma.at}/proposals`,
    {
      id: proposalId,
      title: 'Spring founder panel',
      expectedMember: gretaId,
      goal: 'Connect chapter fellows with local founders.',
      audience: 'Chapter members',
      roughDate: '2028-04-15',
      needs: 'Auditorium and projector',
      currency: 'DKK',
      budgetMinor: 0,
    },
    204,
  );

  const oneOnOneId = randomUUID();
  await gamma.send('POST', `${gamma.at}/one-on-ones`, {
    id: oneOnOneId,
    partnerId: noraId,
    date: '2027-03-10',
    agenda: 'Review onboarding tasks and season goals.',
  });

  const partnerCreated = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Nordic Lab Example',
    ask: 'Host autumn biotech showcase',
    ownerId: gretaId,
    stage: 'lead',
    contacts: [
      {
        name: 'Freja Example',
        role: 'Community Lead',
        email: 'freja@example.org',
        source: 'Chapter intro',
      },
    ],
  });
  const { partner } = (await partnerCreated.json()) as { partner: { id: string } };

  const feed = feedSchema.parse(await (await gamma.send('GET', `${gamma.at}/feed`)).json());
  const publishedEventEntry = feed.items.find((item) => item.kind === 'event');
  const publicationId =
    publishedEventEntry?.kind === 'event' ? publishedEventEntry.subject.id : `event:${eventId}`;

  const inbox = notificationsSchema.parse(
    await (await gamma.send('GET', `${gamma.at}/notifications`)).json(),
  );
  const notificationId = inbox.notifications[0]?.id ?? 'missing-notification';

  return {
    gamma,
    gretaId,
    noraId,
    teamId,
    openTaskId: openTask.id,
    playbookId,
    eventId,
    draftEventId,
    proposalId,
    publicationId,
    notificationId,
    partnerId: partner.id,
    oneOnOneId,
  };
}

const test = base.extend<{ audit: AuditChapter }>({
  audit: [async ({ page }, use) => use(await seedAuditChapter(page)), { timeout: 90_000 }],
});

function resolveRoute(route: AuditedRoute, audit: AuditChapter): string {
  const s = audit.gamma.slug;
  const map: Record<AuditedRoute, string> = {
    '/': '/',
    '/authorize': '/authorize',
    '/invitation': '/invitation',
    '/privacy': '/privacy',
    '/settings/unsubscribe': '/settings/unsubscribe',
    '/sign-in': '/sign-in',
    '/$chapter/board': `/${s}/board`,
    '/$chapter/events': `/${s}/events`,
    '/$chapter/events/$id': `/${s}/events/${audit.eventId}`,
    '/$chapter/events/$id/crew': `/${s}/events/${audit.eventId}/crew`,
    '/$chapter/events/drafts/{-$id}': `/${s}/events/drafts/${audit.draftEventId}`,
    '/$chapter/events/proposals': `/${s}/events/proposals`,
    '/$chapter/events/proposals/$id': `/${s}/events/proposals/${audit.proposalId}`,
    '/$chapter/events/proposals/new': `/${s}/events/proposals/new`,
    '/$chapter/events/review/{-$id}': `/${s}/events/review/${audit.proposalId}`,
    '/$chapter/feedback': `/${s}/feedback`,
    '/$chapter/focus': `/${s}/focus`,
    '/$chapter/growth': `/${s}/growth`,
    '/$chapter/growth/goals': `/${s}/growth/goals`,
    '/$chapter/growth/one-on-ones': `/${s}/growth/one-on-ones`,
    '/$chapter/growth/one-on-ones/$id': `/${s}/growth/one-on-ones/${audit.oneOnOneId}`,
    '/$chapter/growth/opportunities': `/${s}/growth/opportunities`,
    '/$chapter/growth/shared/$id': `/${s}/growth/shared/${audit.noraId}`,
    '/$chapter/health': `/${s}/health`,
    '/$chapter/home': `/${s}/home`,
    '/$chapter/invitations': `/${s}/invitations`,
    '/$chapter/notifications': `/${s}/notifications`,
    '/$chapter/notifications/$id': `/${s}/notifications/${audit.notificationId}`,
    '/$chapter/onboarding': `/${s}/onboarding`,
    '/$chapter/partners': `/${s}/partners`,
    '/$chapter/partners/$id': `/${s}/partners/${audit.partnerId}`,
    '/$chapter/people': `/${s}/people`,
    '/$chapter/people/$id': `/${s}/people/${audit.noraId}`,
    '/$chapter/people/$id/xp': `/${s}/people/${audit.noraId}/xp`,
    '/$chapter/perks': `/${s}/perks`,
    '/$chapter/perks/new': `/${s}/perks/new`,
    '/$chapter/playbooks': `/${s}/playbooks`,
    '/$chapter/playbooks/$id': `/${s}/playbooks/${audit.playbookId}`,
    '/$chapter/playbooks/$id/edit': `/${s}/playbooks/${audit.playbookId}/edit`,
    '/$chapter/playbooks/$id/history': `/${s}/playbooks/${audit.playbookId}/history`,
    '/$chapter/playbooks/new': `/${s}/playbooks/new`,
    '/$chapter/profile': `/${s}/profile`,
    '/$chapter/profile/claude': `/${s}/profile/claude`,
    '/$chapter/publications/$id': `/${s}/publications/${audit.publicationId}`,
    '/$chapter/rank': `/${s}/rank`,
    '/$chapter/search': `/${s}/search`,
    '/$chapter/seasons/new': `/${s}/seasons/new`,
    '/$chapter/session': `/${s}/session`,
    '/$chapter/settings': `/${s}/settings`,
    '/$chapter/settings/import': `/${s}/settings/import`,
    '/$chapter/task/$id': `/${s}/task/${audit.openTaskId}`,
    '/$chapter/task/new': `/${s}/task/new`,
    '/$chapter/teams': `/${s}/teams`,
    '/$chapter/teams/$team': `/${s}/teams/${audit.teamId}`,
    '/$chapter/week': `/${s}/week`,
    '/$chapter/whats-new': `/${s}/whats-new`,
    '/$chapter/xp': `/${s}/xp`,
  };
  return map[route];
}

/** Visits a screen, waits for loading skeletons to settle and an h1 to render, and runs WCAG 2.2 AA axe. */
async function auditScreen(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('[aria-busy="true"]'), `Loading finished on ${path}`).toHaveCount(0, {
    timeout: 15_000,
  });
  await expect(
    page.getByRole('heading', { level: 1 }).first(),
    `Heading rendered on ${path}`,
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[aria-busy="true"]'), `Loading settled on ${path}`).toHaveCount(0, {
    timeout: 15_000,
  });
  await expectNoAccessibilityViolations(page);
}

/** Parses `rgb(r, g, b)` or `rgba(r, g, b, a)` into `[r, g, b]`. */
function rgbChannels(cssColor: string): [number, number, number] {
  const [r = 0, g = 0, b = 0] = (cssColor.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  return [r, g, b];
}

/** Verifies zero running animations and zero non-zero animation/transition durations across the DOM. */
async function expectNoRunningMotion(page: Page, label: string): Promise<void> {
  const report = await page.evaluate(() => {
    const runningAnimations = document
      .getAnimations()
      .filter((animation) => animation.playState === 'running').length;
    const scrollBehavior = getComputedStyle(document.documentElement).scrollBehavior;
    const animated: string[] = [];
    for (const el of document.querySelectorAll('body, body *')) {
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(el, pseudo);
        if (pseudo && style.content === 'none') continue;
        const hasAnim = style.animationName !== 'none' && parseFloat(style.animationDuration) > 0;
        const hasTrans =
          style.transitionProperty !== 'none' &&
          style.transitionDuration.split(',').some((part) => parseFloat(part.trim()) > 0);
        if (hasAnim || hasTrans) {
          animated.push(`<${el.tagName.toLowerCase()}>${pseudo ?? ''}`);
        }
      }
    }
    return { runningAnimations, scrollBehavior, animated };
  });
  expect(report.runningAnimations, `Running animations on ${label}`).toBe(0);
  expect(report.scrollBehavior, `Scroll behavior on ${label}`).not.toBe('smooth');
  expect(report.animated, `Non-zero motion styles on ${label}`).toEqual([]);
}

test('AC1: every screen passes the automated accessibility check and can be used with a keyboard alone @phone', async ({
  page,
  audit,
}) => {
  test.setTimeout(150_000);
  expectCompleteRoutePartition();
  const { gamma } = audit;

  await test.step('Signed-out screens pass WCAG 2.2 AA', async () => {
    await page.context().clearCookies();
    for (const route of ac1PublicRoutes) {
      await auditScreen(page, resolveRoute(route, audit));
    }
    await expect(closeUp(title(page, 'Privacy'))).toBeVisible();
  });

  await test.step('Core workspace, event, session and settings screens pass WCAG 2.2 AA', async () => {
    await gamma.signInAs('greta');
    for (const route of ac1CoreChapterRoutes) {
      if (route === '/$chapter/session') {
        const began = await started(gamma, { label: 'Accessibility audit', minutes: 25 });
        const sessionId = focusSchema.parse(await began.json()).session?.id ?? '';
        await auditScreen(page, resolveRoute(route, audit));
        await gamma.send('POST', `${gamma.at}/sessions/${sessionId}/end`, {});
      } else {
        await auditScreen(page, resolveRoute(route, audit));
      }
    }
    await expect(closeUp(title(page, 'Home'))).toBeVisible();
  });

  await test.step('Skip link appears on first Tab', async () => {
    await page.goto(`/${gamma.slug}/home`);
    await expect(title(page, 'Home')).toBeVisible();
    await expect(page.locator('main a[href], main button:enabled').nth(1)).toBeVisible();

    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content', exact: true });
    await expect(closeUp(skip)).toBeFocused();
    const skipRing = await focusRingOf(skip);
    expect(skipRing).toMatchObject({ line: '2px solid', uncut: true });
    await caption(page, 'Skip link appears on first Tab', 'bottom');
  });

  await test.step('Skip link, More sheet and palette work by keyboard', async () => {
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('main-content');

    // Tab advances into main controls and Shift+Tab returns without any keyboard trap.
    await page.keyboard.press('Tab');
    const firstInMain = await page.evaluate(() => ({
      inMain: document.activeElement?.closest('main') !== null,
      tag: document.activeElement?.tagName ?? '',
    }));
    expect(firstInMain.inMain, 'Tab enters main controls').toBe(true);
    await page.keyboard.press('Tab');
    const secondTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(secondTag).not.toBe('BODY');
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('main') !== null)).toBe(true);

    // Open and close More sheet by keyboard; Escape restores focus to More.
    const more = button(page, 'More');
    await more.focus();
    await page.keyboard.press('Enter');
    const moreDialog = page.getByRole('dialog', { name: 'More', exact: true });
    await expect(moreDialog).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.keyboard.press('Escape');
    await expect(moreDialog).toBeHidden();
    await expect(more).toBeFocused();

    // Open Command Palette via Ctrl+K, verify WCAG, and jump to Board by keyboard alone.
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true });
    await expect(palette).toBeVisible();
    await expectNoAccessibilityViolations(page);
    const combobox = palette.getByRole('combobox', {
      name: 'Jump to a place, start a session or find a task',
      exact: true,
    });
    await combobox.fill('Board');
    await combobox.press('Enter');
    await expect(palette).toBeHidden();
    await expect(title(page, 'Board')).toBeVisible();
    await expect(closeUp(button(page, 'New task'))).toBeVisible();
  });

  await test.step('Claim a task using the keyboard alone', async () => {
    const taskLink = page.getByRole('link', {
      name: 'Prepare lab safety checklist',
      exact: true,
    });
    await expect(taskLink).toBeVisible();
    await taskLink.focus();
    await page.keyboard.press('Enter');
    await expect(title(page, 'Prepare lab safety checklist')).toBeVisible();

    const claim = button(page, 'Claim task');
    await claim.scrollIntoViewIfNeeded();
    await claim.focus();
    const claimRing = await focusRingOf(claim);
    expect(claimRing).toMatchObject({ line: '2px solid', uncut: true });
    await page.keyboard.press('Enter');

    await expect(page.getByText('You hold this task.', { exact: true })).toBeVisible();
    const sendForReview = button(page, 'Send for review');
    await sendForReview.scrollIntoViewIfNeeded();
    await expect(closeUp(sendForReview)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('All remaining workspace, event, and focus routes pass axe-core WCAG 2.2 AA', async ({
  page,
  audit,
}) => {
  test.setTimeout(180_000);
  expectCompleteRoutePartition();
  await audit.gamma.signInAs('greta');
  for (const route of remainingWorkspaceAndEventRoutes) {
    await auditScreen(page, resolveRoute(route, audit));
  }
});

test('All remaining growth, people, partners, and settings routes pass axe-core WCAG 2.2 AA', async ({
  page,
  audit,
}) => {
  test.setTimeout(180_000);
  expectCompleteRoutePartition();
  await audit.gamma.signInAs('greta');
  for (const route of remainingGrowthAndAdminRoutes) {
    await auditScreen(page, resolveRoute(route, audit));
  }
});

test('AC2: text and controls meet the contrast rules, including on tinted backgrounds @phone', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const gamma = await gammaWith(page, { carl: 'lead' });
  const gretaId = meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member
    .id;

  // Claim a task and age it 7 days so it renders both the tinted "What done looks like" card and
  // the tinted "Are you still on it?" nudge group with a real secondary button inside it.
  const nudgedTask = await gamma.task({
    title: 'Prepare lab safety checklist',
    why: 'Every volunteer needs clear lab orientation before hosting visitors.',
    done: 'Checklist is reviewed with leads and posted in the welcome guide.',
    state: 'open',
    size: 'medium',
  });
  await gamma.send('POST', `${gamma.at}/tasks/${nudgedTask.id}/claim`);
  await daysPass(page, gamma, 7);

  // Approve a fresh task this week so Greta holds a #1 podium row in Rank on every accent.
  const finishedTask = await gamma.task({
    title: 'Draft welcome slides',
    why: 'New members see chapter goals during orientation.',
    done: 'Slides shared with leads and ready for the kickoff.',
    state: 'open',
    size: 'medium',
  });
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/claim`);
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/submit`, {
    note: 'Welcome slides drafted for orientation.',
    links: ['https://example.com/welcome-slides'],
  });
  await gamma.signInAs('carl');
  await gamma.send('POST', `${gamma.at}/tasks/${finishedTask.id}/approve`);
  await gamma.signInAs('greta');

  for (const accent of accents) {
    await test.step(`Contrast passes on ${accent} tinted surfaces`, async () => {
      await gamma.send('PATCH', `${gamma.at}/settings`, { accent, expectedMember: gretaId });

      // 1. Tinted card ("What done looks like") and tinted nudge secondary control on Task detail.
      await page.goto(`/${gamma.slug}/task/${nudgedTask.id}`);
      await expect(page.locator(`[data-accent="${accent}"]`)).toHaveCount(1);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
      const doneHeading = page.getByRole('heading', { name: 'What done looks like', exact: true });
      await doneHeading.scrollIntoViewIfNeeded();
      await expect(doneHeading).toBeVisible();

      const taskTinted = await doneHeading.evaluate((heading) => {
        const box = heading.closest('section');
        const body = box?.querySelector('p');
        if (!box || !body) return null;
        const boxStyle = getComputedStyle(box);
        const headStyle = getComputedStyle(heading);
        const bodyStyle = getComputedStyle(body);
        return {
          bg: boxStyle.backgroundColor,
          headFg: headStyle.color,
          bodyFg: bodyStyle.color,
        };
      });
      expect(taskTinted).not.toBeNull();
      const bgRgb = rgbChannels(taskTinted?.bg ?? '');
      const headRgb = rgbChannels(taskTinted?.headFg ?? '');
      const bodyRgb = rgbChannels(taskTinted?.bodyFg ?? '');
      expect(contrast(headRgb, bgRgb), `${accent} heading on tinted card`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(bodyRgb, bgRgb), `${accent} body text on tinted card`).toBeGreaterThanOrEqual(
        4.5,
      );
      // Yellow accent must use black ink, never low-contrast dark yellow.
      if (accent === 'yellow') {
        expect(taskTinted?.headFg).toBe('rgb(0, 0, 0)');
      }

      // Real rendered secondary button inside the tinted nudge container ("Are you still on it?").
      const stillOnIt = button(page, 'Yes, still on it');
      await stillOnIt.scrollIntoViewIfNeeded();
      await expect(stillOnIt).toBeVisible();
      const tintedControl = await stillOnIt.evaluate((btn) => {
        const container = btn.closest('section');
        if (!container) return null;
        const btnStyle = getComputedStyle(btn);
        const containerStyle = getComputedStyle(container);
        return {
          containerBg: containerStyle.backgroundColor,
          borderColor: btnStyle.borderTopColor,
          borderToken: containerStyle.getPropertyValue('--color-line-strong').trim(),
        };
      });
      expect(tintedControl).not.toBeNull();
      expect(tintedControl?.borderToken.toLowerCase()).toBe('#5b616e');
      expect(tintedControl?.borderColor).toBe('rgb(91, 97, 110)');
      expect(
        contrast(
          rgbChannels(tintedControl?.borderColor ?? ''),
          rgbChannels(tintedControl?.containerBg ?? ''),
        ),
        `${accent} secondary button border on tinted container`,
      ).toBeGreaterThanOrEqual(3);
      await expectNoAccessibilityViolations(page);

      // 2. Tinted own row + solid accent podium pill on Rank.
      await page.goto(`/${gamma.slug}/rank`);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
      await expect(title(page, 'Rank')).toBeVisible();
      const ownRow = page.locator('li.bg-accent-tint').first();
      await ownRow.scrollIntoViewIfNeeded();
      await expect(closeUp(ownRow)).toBeVisible();
      const rankTinted = await ownRow.evaluate((row) => {
        const rowBg = getComputedStyle(row).backgroundColor;
        const soft = row.querySelector('.text-ink-soft');
        const podium = row.querySelector('.bg-accent');
        return {
          rowBg,
          nameFg: getComputedStyle(row).color,
          softFg: soft ? getComputedStyle(soft).color : '',
          podiumBg: podium ? getComputedStyle(podium).backgroundColor : '',
          podiumFg: podium ? getComputedStyle(podium).color : '',
        };
      });
      expect(rankTinted.softFg, `${accent} Rank muted XP present`).toBeTruthy();
      expect(rankTinted.podiumBg, `${accent} Rank podium pill present`).toBeTruthy();
      expect(rankTinted.podiumFg, `${accent} Rank podium pill ink present`).toBeTruthy();
      expect(
        contrast(rgbChannels(rankTinted.nameFg), rgbChannels(rankTinted.rowBg)),
        `${accent} Rank name on tinted row`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(rgbChannels(rankTinted.softFg), rgbChannels(rankTinted.rowBg)),
        `${accent} Rank muted XP on tinted row`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(rgbChannels(rankTinted.podiumFg), rgbChannels(rankTinted.podiumBg)),
        `${accent} Rank podium pill`,
      ).toBeGreaterThanOrEqual(4.5);
      await expectNoAccessibilityViolations(page);
    });
  }
});

test('AC3: movement stops when my device asks for reduced motion @phone', async ({ page }) => {
  test.setTimeout(90_000);
  const gamma = await gammaWith(page);
  const openTask = await gamma.task({
    title: 'Prepare lab safety checklist',
    why: 'Every volunteer needs clear lab orientation before hosting visitors.',
    done: 'Checklist is reviewed with leads and posted in the welcome guide.',
    state: 'open',
    size: 'medium',
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await test.step('Home, Board and Profile have zero motion', async () => {
    for (const [label, path] of [
      ['Home', `/${gamma.slug}/home`],
      ['Board', `/${gamma.slug}/board`],
      ['Profile', `/${gamma.slug}/profile`],
    ] as const) {
      await page.goto(path);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
      await expect(title(page, label === 'Profile' ? 'Your profile' : label)).toBeVisible();
      await expectNoRunningMotion(page, label);
    }
    await expect(closeUp(title(page, 'Your profile'))).toBeVisible();
  });

  let sessionId = '';
  await test.step('Session orb stands still under reduced motion', async () => {
    const began = await started(gamma, { label: 'Quiet focus check', minutes: 25 });
    sessionId = focusSchema.parse(await began.json()).session?.id ?? '';
    await page.goto(`/${gamma.slug}/session`);
    await expect(title(page, 'Quiet focus check')).toBeVisible();
    await expect(page.locator('.orb')).toBeVisible();
    await expect(button(page, 'Pause')).toBeVisible();
    await expectNoRunningMotion(page, 'Session');
  });
  await gamma.send('POST', `${gamma.at}/sessions/${sessionId}/end`, {});

  await test.step('Sheets, palette and toasts have zero motion', async () => {
    await page.goto(`/${gamma.slug}/task/${openTask.id}`);
    await expect(title(page, 'Prepare lab safety checklist')).toBeVisible();
    await expectNoRunningMotion(page, 'Task');

    // Open More sheet under reduced motion.
    await button(page, 'More').click();
    const moreDialog = page.getByRole('dialog', { name: 'More', exact: true });
    await expect(moreDialog).toBeVisible();
    await expectNoRunningMotion(page, 'More sheet');
    await page.keyboard.press('Escape');
    await expect(moreDialog).toBeHidden();

    // Open Command Palette under reduced motion.
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette', exact: true });
    await expect(palette).toBeVisible();
    await expectNoRunningMotion(page, 'Command palette');
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    // Freeze the page clock before raising the Toast so it stays on screen during evidence close-up.
    const saveTemplate = button(page, 'Save as template');
    await saveTemplate.scrollIntoViewIfNeeded();
    await stopClock(page);
    await saveTemplate.click();
    const toast = page.getByText('Saved as a template.', { exact: true });
    await expect(closeUp(toast)).toBeVisible();
    await expectNoRunningMotion(page, 'Toast');
  });
  await page.clock.resume();
});
