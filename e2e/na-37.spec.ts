import { feedCommentSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { closeUp, test } from './support/evidence';
import { desktop, phone } from '../scripts/lib/screens.mjs';
import { gammaWith, names } from './support/gamma';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { expectFocusThenTab, holdAnswers } from './support/keyboard';

async function home(page: Page, slug: string, title: string) {
  await page.goto(`/${slug}/home`);
  return page
    .getByRole('list', { name: 'Feed' })
    .getByRole('listitem')
    .filter({
      has: page.getByRole('link', { name: title, exact: true }),
    });
}

async function seen(part: Locator) {
  await part.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  return closeUp(part);
}

// Greta approves work that Nora has actually claimed and submitted.
async function finishedByNora(gamma: Awaited<ReturnType<typeof gammaWith>>, title: string) {
  await gamma.signInAs('greta');
  const task = await gamma.task({
    title,
    why: 'Prepare the workshop.',
    done: 'Ready for the workshop.',
    state: 'open',
  });
  const at = `${gamma.at}/tasks/${task.id}`;
  await gamma.signInAs('nora');
  await gamma.send('POST', at + '/claim');
  await gamma.send('POST', at + '/submit', {
    note: 'Ready for the workshop.',
    links: ['https://example.com/workshop'],
  });
  await gamma.signInAs('greta');
  await gamma.send('POST', at + '/approve');
  return task;
}

async function memberOnHome(page: Page, name: string) {
  const identity = page.getByText(`You are signed in as ${name}, a member of Gamma.`, {
    exact: true,
  });
  await expect(closeUp(identity)).toBeVisible();
}

async function carlOpensNorasWork(page: Page) {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const task = await finishedByNora(gamma, 'Book the room');
  await gamma.signInAs('carl');
  const row = await home(page, gamma.slug, task.title);
  await test.step('Carl opens Home as a member', () => memberOnHome(page, names.carl));
  await test.step('Nora finished “Book the room”', async () => {
    await expect(await seen(row.getByText(/Nora Example finished/))).toBeVisible();
  });
  return { gamma, task, row };
}

// Hold the browser's write so every pending assertion happens before the server can answer.
async function holdComment(page: Page) {
  let release!: (save: boolean) => void;
  const gate = new Promise<boolean>((resolve) => {
    release = resolve;
  });
  await page.route(
    '**/feed/*/comments',
    async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      if (await gate) await route.continue();
      else await route.fulfill({ status: 503, body: '' });
    },
    { times: 1 },
  );
  return async (save: boolean) => {
    const answered = page.waitForResponse(
      (r) => r.request().method() === 'PUT' && r.url().endsWith('/comments'),
    );
    release(save);
    expect((await answered).status()).toBe(save ? 200 : 503);
  };
}

test('AC1: cheer once and take it back before the server answers', async ({ page }) => {
  const { row } = await carlOpensNorasWork(page);
  await expect(row).toBeVisible();
  const cheer = row.getByRole('button', { name: /cheer/i });
  await expect(cheer).toHaveText('Cheer · 0');
  await expect(cheer).toHaveAttribute('aria-pressed', 'false');
  await test.step('A failed cheer restores the count', async () => {
    await page.route('**/feed/*/cheer', (route) => route.abort(), { times: 1 });
    await cheer.press('Enter');
    await expect(row.getByRole('alert')).toContainText('Try again');
    await expect(cheer).toHaveAttribute('aria-pressed', 'false');
    await expect(await seen(cheer)).toContainText('0');
    await expect(cheer).toBeFocused();
  });
  for (const [on, count] of [
    [true, 1],
    [false, 0],
  ] as const) {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      '**/feed/*/cheer',
      async (route) => {
        await gate;
        await route.continue();
      },
      { times: 1 },
    );
    const saved = page.waitForResponse((r) => r.url().endsWith('/cheer') && r.ok());
    try {
      await test.step(on ? 'Carl cheers once' : 'Carl takes his cheer back', async () => {
        await cheer.press('Enter');
        await expect(await seen(cheer)).toHaveText(`Cheer · ${count}`);
        await expect(cheer).toHaveAttribute('aria-pressed', String(on));
        await expect(cheer).toBeFocused();
      });
    } finally {
      release?.();
    }
    await saved;
    await page.reload();
    await test.step(
      on ? 'The cheer survives a reload' : 'The count stays at zero after reload',
      async () => {
        await expect(cheer).toHaveAttribute('aria-pressed', String(on));
        await expect(await seen(cheer)).toHaveText(`Cheer · ${count}`);
      },
    );
  }
  await test.step('One gesture counts once', async () => {
    const saved = page.waitForResponse((r) => r.url().endsWith('/cheer') && r.ok());
    await cheer.focus();
    await page.keyboard.down('Enter');
    await saved;
    await expect(cheer).toBeEnabled();
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(await seen(cheer)).toHaveAttribute('aria-pressed', 'true');
    await cheer.dispatchEvent('click', { detail: 2 });
    await expect(cheer).toHaveAttribute('aria-pressed', 'true');
  });
});

test('AC2: post a comment that another member can read @phone', async ({ page }) => {
  const { gamma, task, row } = await carlOpensNorasWork(page);
  const comments = row.getByRole('button', { name: /Comments/ });
  const field = row.getByRole('textbox', { name: 'Add a comment' });
  const body = 'Thanks for booking the room, Nora!';
  const post = row.getByRole('button', { name: 'Post comment' });
  const entry = (body: string) => row.getByText(body, { exact: true }).and(row.locator('p'));
  await comments.press('Enter');
  await expect(field).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(field).toBeHidden();
  await expect(comments).toBeFocused();
  await page.route('**/feed/*/comments', (route) => route.abort());
  await comments.press('Enter');
  await expect(row.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(row.getByRole('button', { name: 'Try again' })).toBeFocused();
  await page.unroute('**/feed/*/comments');
  await page.keyboard.press('Enter');
  await expect(field).toBeFocused();
  await expect(post).toHaveJSProperty('disabled', true);
  await test.step('Carl thanks Nora for booking the room', async () => {
    await field.fill(body);
    await expect(await seen(field)).toHaveValue(body);
  });
  await page.reload();
  await comments.press('Enter');
  await expect(field).toHaveValue(body);
  const refuse = await holdComment(page);
  await test.step('Carl’s comment appears straight away', async () => {
    await post.press('Enter');
    await expect(closeUp(comments)).toHaveText('Comments · 1');
    await expect(await seen(entry(body))).toBeVisible();
  });
  await test.step('A failed post keeps the draft', async () => {
    await refuse(false);
    await expect(row.getByRole('alert')).toContainText('Try again');
    await expect(entry(body)).toHaveCount(0);
    await expect(comments).toHaveText('Comments · 0');
    await expect(await seen(field)).toHaveValue(body);
  });
  const retry = await holdComment(page);
  const submitting = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/comments'),
  );
  await row.getByRole('button', { name: 'Try again' }).press('Enter');
  await field.press('Escape');
  await expect(field).toBeHidden();
  // Nora posts from another session while Carl's write is still on its way.
  await gamma.signInAs('nora');
  await gamma.send('PUT', (await submitting).url(), {
    id: crypto.randomUUID(),
    body: 'See you there!',
  });
  await gamma.signInAs('carl');
  await retry(true);
  await expect(comments).toBeFocused();
  await expect(comments).toHaveText('Comments · 2');
  await test.step('Reopen the saved discussion', async () => {
    await comments.press('Enter');
    await expect(post).toHaveJSProperty('disabled', true);
    await expect(field).toBeEmpty();
    await expect(await seen(entry(body))).toBeVisible();
  });
  const next = 'I can bring the name tags.';
  const newer = 'I can also bring pens.';
  const save = await holdComment(page);
  await test.step('Reopen while the post is pending', async () => {
    await field.fill(next);
    await post.press('Enter');
    await comments.press('Enter');
    await expect(field).toBeHidden();
    await comments.press('Enter');
    await expect(comments).toHaveText('Comments · 3');
    await expect(await seen(entry(next))).toBeVisible();
  });
  await test.step('A newer draft survives the save', async () => {
    await field.fill(newer);
    await save(true);
    await expect(post).toBeEnabled();
    await expect(entry(next)).toHaveCount(1);
    await expect(await seen(field)).toHaveValue(newer);
  });
  const correction = 'I’ll bring the blue pens.';
  await test.step('Edit the comment after a failed post', async () => {
    const refused = await holdComment(page);
    await post.press('Enter');
    await refused(false);
    await expect(field).toHaveValue(newer);
    await field.fill(correction);
    await expect(await seen(row.getByRole('blockquote'))).toHaveText(newer);
  });
  await test.step('Discard the retry and keep the correction', async () => {
    await row.getByRole('button', { name: 'Discard retry' }).press('Enter');
    await expect(await seen(field)).toHaveValue(correction);
    await expectFocusThenTab(field, post);
  });
  await page.keyboard.press('Enter');
  await expect(field).toBeEmpty();
  await expect(comments).toHaveText('Comments · 4');
  await gamma.signInAs('nora');
  await home(page, gamma.slug, task.title);
  await test.step('Nora opens Home as a member', () => memberOnHome(page, names.nora));
  await comments.press('Enter');
  await field.press('Escape');
  await expect(comments).toBeFocused();
  await expect(field).toBeHidden();
  await test.step('Nora reads Carl’s comment on her work', async () => {
    await comments.press('Enter');
    const comment = entry(body).locator('..');
    await expect(await seen(comment)).toBeVisible();
    await expect(comment.getByText(names.carl, { exact: true })).toBeVisible();
    await expect(entry(body)).toHaveCount(1);
    await expect(entry(next)).toBeVisible();
  });
  await test.step('Nora sees only Carl’s posted correction', async () => {
    const comment = entry(correction).locator('..');
    await expect(await seen(comment)).toBeVisible();
    await expect(comment.getByText(names.carl, { exact: true })).toBeVisible();
    await expect(entry(correction)).toHaveCount(1);
    await expect(entry(newer)).toHaveCount(0);
  });
  await expectNoAccessibilityViolations(page);
});

test('AC3: the author gets one notification for each feed item @phone', async ({ page }) => {
  if (test.info().project.name === 'verify') await page.setViewportSize(desktop.viewport);
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const room = await finishedByNora(gamma, 'Book the room');
  const tags = await finishedByNora(gamma, 'Print the tags');
  for (const [actor, task, count] of [
    ['greta', room, 1],
    ['carl', room, 2],
    ['carl', tags, 1],
  ] as const) {
    await gamma.signInAs(actor);
    const row = await home(page, gamma.slug, task.title);
    await test.step(`${names[actor].split(' ')[0]} cheers “${task.title}”`, async () => {
      const cheer = row.getByRole('button', { name: /cheer/i });
      await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/cheer') && r.ok()),
        cheer.press('Enter'),
      ]);
      await expect(await seen(cheer)).toContainText(String(count));
    });
  }
  await gamma.signInAs('nora');
  await home(page, gamma.slug, room.title);
  const notices = page
    .getByRole('list', { name: 'Notifications' })
    .getByRole('listitem')
    .filter({ hasText: /cheer/ });
  await expect(notices).toHaveCount(2);
  for (const [task, cheers] of [
    [room, '2 cheers'],
    [tags, '1 cheer'],
  ] as const) {
    const label = `${cheers} on “${task.title}”.`;
    const notice = notices.filter({ hasText: label });
    const link = notice.getByRole('link');
    await test.step(`${cheers} for “${task.title}”`, async () => {
      await expect(link).toHaveAccessibleName(
        `${label} ${await notice.locator('time').innerText()}`,
      );
      await expect(link).toHaveAttribute(
        'href',
        new RegExp(`^/${gamma.slug}/task/${task.id}#notice=.+&recipient=.+$`),
      );
      const sentence = notice.getByText(label, { exact: true });
      await expect(await seen(sentence)).toBeVisible();
      await link.focus();
      await expect(link).toBeFocused();
      const point = await link.evaluate((a) => {
        const box = a.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        return {
          width: box.width,
          height: box.height,
          cornersHit: [-21, 21].every((dx) =>
            [-21, 21].every((dy) => document.elementFromPoint(x + dx, y + dy)?.closest('a') === a),
          ),
        };
      });
      expect(point.width).toBeGreaterThanOrEqual(44);
      expect(point.height).toBeGreaterThanOrEqual(44);
      expect(point.cornersHit).toBe(true);
    });
    const bounds = await link.boundingBox();
    if (!bounds) throw new Error('The notification link is missing.');
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2 + (task === room ? -21 : 21);
    if (test.info().project.use.hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await expect(page).toHaveURL(new RegExp(`/task/${task.id}$`));
    await page.goBack();
  }
  await test.step('Nora opens “Book the room” by keyboard', async () => {
    const links = notices.getByRole('link');
    await links.first().focus();
    await page.keyboard.press('Tab');
    await expect(links.nth(1)).toBeFocused();
    const destination = await links.nth(1).getAttribute('href');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL((url) => url.pathname === destination?.split('#')[0]);
    await page.setViewportSize(phone.viewport);
    await expect(
      await seen(page.getByRole('heading', { level: 1, name: room.title, exact: true })),
    ).toBeVisible();
  });
});

test('Tab through a pending comment, its answer and its retry @phone', async ({ page }) => {
  if (test.info().project.name === 'verify') await page.setViewportSize(desktop.viewport);
  const gamma = await gammaWith(page, { nora: 'member' });
  const row = await home(page, gamma.slug, names.nora);
  const toggle = row.getByRole('button', { name: /Comments/ });
  const field = row.getByRole('textbox', { name: 'Add a comment' });
  const post = row.getByRole('button', { name: 'Post comment' });
  const retry = row.getByRole('button', { name: 'Try again' });
  const nextRow = page.getByRole('listitem').filter({
    has: page.getByRole('link', { name: names.greta, exact: true }),
  });
  const nextLink = nextRow.getByRole('link');
  const nextCheer = nextRow.getByRole('button', { name: /Cheer/ });
  await toggle.press('Enter');

  async function startWrite(action: Locator, nextDraft?: string) {
    const answer = await holdComment(page);
    const requested = page.waitForRequest(
      (r) => r.method() === 'PUT' && r.url().endsWith('/comments'),
    );
    await action.press('Enter');
    await requested;
    await expect(field).toBeFocused();
    if (nextDraft) await field.fill(nextDraft);
    await expectFocusThenTab(field, post);
    await expect(post).toHaveAttribute('aria-busy', 'true');
    return answer;
  }

  await test.step('Tab while posting and after the comment arrives', async () => {
    await field.fill('I can set up the room.');
    const save = await startWrite(post);
    await save(true);
    await expect(post).toHaveJSProperty('disabled', true);
    await expectFocusThenTab(field, await seen(nextLink));
  });

  await test.step('A failed post keeps its retry under the keyboard', async () => {
    await field.fill('I can bring pens.');
    const fail = await startWrite(post);
    await fail(false);
    await expect(row.getByRole('alert')).toContainText('Try again');
    await expectFocusThenTab(retry, await seen(nextLink));
  });

  await test.step('Moving to another item during a retry keeps that place', async () => {
    const save = await startWrite(retry);
    await expectFocusThenTab(post, nextLink);
    await save(true);
    await expect(post).toHaveJSProperty('disabled', true);
    await expectFocusThenTab(nextLink, await seen(nextCheer));
  });

  await test.step('A separate draft survives a failed post and retry', async () => {
    await field.fill('I can check the projector.');
    const nextDraft = 'The slides are ready.';
    const fail = await startWrite(post, nextDraft);
    await fail(false);
    await expect(post).toHaveJSProperty('disabled', true);
    await expectFocusThenTab(field, nextLink);
    const save = await startWrite(retry);
    await save(true);
    await expect(field).toHaveValue(nextDraft);
    await expect(post).toBeEnabled();
    await expectFocusThenTab(post, await seen(nextLink));
  });

  await test.step('Moving to another item before a failure keeps that place', async () => {
    const fail = await startWrite(post);
    await expectFocusThenTab(post, nextLink);
    await fail(false);
    await expect(retry).toBeEnabled();
    await expectFocusThenTab(nextLink, await seen(nextCheer));
  });
});

test('Discussion keeps the keyboard through delayed reads, failures and retries', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const row = await home(page, gamma.slug, names.nora);
  const toggle = row.getByRole('button', { name: /Comments/ });
  const cheer = row.getByRole('button', { name: /Cheer/ });
  const field = row.getByRole('textbox', { name: 'Add a comment' });
  const post = row.getByRole('button', { name: 'Post comment' });
  const retry = row.getByRole('button', { name: 'Try again' });
  const endpoint = '**/feed/*/comments';
  const first = await holdAnswers(page, endpoint);
  await toggle.press('Enter');
  await first.requested;
  await expect(toggle).toBeFocused();
  first.answer(true);
  await expect(field).toBeVisible();
  await expectFocusThenTab(toggle, field);
  await page.keyboard.type('Draft for later');
  await page.keyboard.press('Escape');

  for (const move of [false, true]) {
    const failed = await holdAnswers(page, endpoint);
    await page.keyboard.press('Enter');
    await failed.requested;
    failed.answer(false);
    await expect(retry).toBeVisible();
    await expectFocusThenTab(toggle, retry);
    const failedAgain = await holdAnswers(page, endpoint);
    await page.keyboard.press('Enter');
    await failedAgain.requested;
    await expect(toggle).toBeFocused();
    failedAgain.answer(false);
    await expect(retry).toBeVisible();
    await expectFocusThenTab(toggle, retry);
    const recovered = await holdAnswers(page, endpoint);
    await page.keyboard.press('Enter');
    await recovered.requested;
    await expect(toggle).toBeFocused();
    if (move) {
      await page.keyboard.press('Shift+Tab');
      await expect(cheer).toBeFocused();
    }
    recovered.answer(true);
    await expect(field).toHaveValue('Draft for later');
    if (move) await expectFocusThenTab(cheer, toggle);
    else await expectFocusThenTab(field, post);
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
  }
});

for (const accepted of [false, true]) {
  test(`Discarding a retry keeps the edited draft after a ${accepted ? 'lost acknowledgement' : 'declined write'} @phone`, async ({
    page,
  }) => {
    const gamma = await gammaWith(page, { nora: 'member' });
    const row = await home(page, gamma.slug, names.nora);
    const toggle = row.getByRole('button', { name: /Comments/ });
    const field = row.getByRole('textbox', { name: 'Add a comment' });
    const post = row.getByRole('button', { name: 'Post comment' });
    const discard = row.getByRole('button', { name: 'Discard retry' });
    const entry = (body: string) => row.getByText(body, { exact: true }).and(row.locator('p'));
    const original = 'Meet in the small room.';
    const corrected = 'Meet in the main room.';
    const writes: { id: string; body: string }[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().endsWith('/comments'))
        writes.push(feedCommentSchema.parse(r.postDataJSON()));
    });
    await toggle.press('Enter');
    await field.fill(original);
    await page.route(
      '**/feed/*/comments',
      async (route) => {
        if (accepted) {
          expect((await route.fetch()).ok()).toBe(true);
          await route.abort();
        } else await route.fulfill({ status: 422 });
      },
      { times: 1 },
    );
    await post.press('Enter');
    await expect(row.getByRole('alert')).toBeVisible();
    await expect(field).toHaveValue(original);
    await field.fill(corrected);
    if (!accepted) {
      await page.reload();
      await toggle.press('Enter');
    }
    await expect(field).toHaveValue(corrected);
    await expect(row.getByRole('blockquote')).toHaveText(original);
    await expect(row.getByText('A comment that already posted will stay.')).toBeVisible();
    await discard.press('Enter');
    await expect(field).toHaveValue(corrected);
    await expect(discard).toHaveCount(0);
    await expect(row.getByRole('blockquote')).toHaveCount(0);
    await expect(entry(original)).toHaveCount(Number(accepted));
    await expectFocusThenTab(field, post);
    await page.keyboard.press('Enter');
    await expect(entry(corrected)).toBeVisible();
    await expect(field).toBeEmpty();
    await expect(toggle).toHaveText(`Comments · ${accepted ? 2 : 1}`);
    expect(writes.map(({ body }) => body)).toEqual([original, corrected]);
    expect(new Set(writes.map(({ id }) => id)).size).toBe(2);
    await gamma.signInAs('nora');
    await home(page, gamma.slug, names.nora);
    await toggle.press('Enter');
    await expect(entry(corrected)).toHaveCount(1);
    await expect(entry(original)).toHaveCount(Number(accepted));
    await expect(discard).toHaveCount(0);
  });
}

test('Retrying an unconfirmed comment keeps its ID and the separate draft @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const row = await home(page, gamma.slug, names.nora);
  const comments = row.getByRole('button', { name: /Comments/ });
  const field = row.getByRole('textbox', { name: 'Add a comment' });
  const post = row.getByRole('button', { name: 'Post comment' });
  const entry = (body: string) => row.getByText(body, { exact: true }).and(row.locator('p'));
  const newer = 'I can also bring pens.';
  await comments.press('Enter');
  await field.fill(newer);
  // Keep the payloads the browser actually sends, including a write that reaches the
  // worker but whose response never reaches the discussion.
  const writes: unknown[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().endsWith('/comments')) writes.push(r.postDataJSON());
  });
  await test.step('A newer draft survives a failed post', async () => {
    const fail = await holdComment(page);
    await post.press('Enter');
    await expect(comments).toHaveText('Comments · 1');
    await expect(entry(newer)).toBeVisible();
    await field.fill('Share the final headcount.');
    await field.press('Escape');
    await fail(false);
    await expect(comments).toHaveText('Comments · 0');
    await comments.press('Enter');
    await expect(row.getByRole('alert')).toContainText('Try again');
    await expect(entry(newer)).toHaveCount(0);
    await expect(await seen(field)).toHaveValue('Share the final headcount.');
  });
  await page.reload();
  await comments.press('Enter');
  await expect(field).toHaveValue('Share the final headcount.');
  const tryAgain = row.getByRole('button', { name: 'Try again' });
  await test.step('Recover the earlier comment after reload', async () => {
    await expect(tryAgain).toBeVisible();
    await expect(await seen(row.getByText(newer, { exact: true }))).toBeVisible();
    await expect(field).toHaveValue('Share the final headcount.');
  });
  // Lose the answer to a committed write. Retrying its original ID must be harmless.
  await page.route(
    '**/feed/*/comments',
    async (route) => {
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort();
    },
    { times: 1 },
  );
  await tryAgain.press('Enter');
  await expect(tryAgain).toBeVisible();
  const acknowledge = await holdComment(page);
  await tryAgain.press('Enter');
  await expect(comments).toHaveText('Comments · 1');
  const latest = 'Share the final headcount tomorrow.';
  await field.fill(latest);
  await acknowledge(true);
  await test.step('Retry saves the earlier comment once', async () => {
    await expect(tryAgain).toHaveCount(0);
    await expect(await seen(entry(newer))).toHaveCount(1);
    await expect(comments).toHaveText('Comments · 1');
    expect(writes[0]).toEqual({ id: expect.any(String), body: newer });
    expect(writes).toEqual(Array(3).fill(writes[0]));
  });
  await page.reload();
  await comments.press('Enter');
  await test.step('Keep writing the next comment', async () => {
    await expect(tryAgain).toHaveCount(0);
    await expect(await seen(field)).toHaveValue(latest);
    await expect(post).toBeEnabled();
  });
  // A new submission also survives leaving before its very first response.
  let drop!: () => void;
  const left = new Promise<void>((resolve) => {
    drop = resolve;
  });
  await page.route(
    '**/feed/*/comments',
    async (route) => {
      await left;
      await route.abort();
    },
    { times: 1 },
  );
  const outgoing = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/comments'),
  );
  await post.press('Enter');
  const inFlight = await outgoing;
  const afterReload = 'I’ll check the room capacity.';
  await field.fill(afterReload);
  await page.reload();
  drop();
  await comments.press('Enter');
  await expect(tryAgain).toBeVisible();
  await expect(row.getByText(latest, { exact: true })).toBeVisible();
  await expect(field).toHaveValue(afterReload);
  // The server eventually commits that original request. The next read acknowledges
  // the saved ID, even though the original page cannot receive its response.
  await gamma.send('PUT', inFlight.url(), inFlight.postDataJSON());
  await field.press('Escape');
  await comments.press('Enter');
  await expect(tryAgain).toHaveCount(0);
  await expect(entry(latest)).toHaveCount(1);
  await expect(field).toHaveValue(afterReload);

  await gamma.signInAs('nora');
  await home(page, gamma.slug, names.nora);
  await comments.press('Enter');
  await field.press('Escape');
  await expect(comments).toBeFocused();
  await expect(field).toBeHidden();
  await test.step('Nora reads Greta’s comment', async () => {
    await comments.press('Enter');
    await expect(await seen(entry(newer).locator('..'))).toContainText(names.greta);
    await expect(entry(newer)).toHaveCount(1);
    await expect(entry(latest)).toHaveCount(1);
    await expect(entry(afterReload)).toHaveCount(0);
  });
  await expectNoAccessibilityViolations(page);
});
