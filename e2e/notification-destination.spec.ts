import { activitySchema, meSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test } from './support/evidence';
import { names, ownPage } from './support/gamma';
import { endAccess, inbox, inboxForRefusal } from './support/inbox';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

const noteText = 'I prepared the welcome signs.';
const evidence = 'https://example.com/proof\nhttps://example.com/signs';
const commentText = 'Prepare the welcome table.';

async function taskFromHome(page: Page, options?: 'coordinator' | 'offline removal') {
  const visit =
    options === 'offline removal'
      ? await inboxForRefusal(page, 'removed')
      : await inbox(page, options);
  await page.goto('/' + visit.chapter.slug + '/home');
  await page.getByRole('list', { name: 'Notifications' }).getByRole('link').first().press('Enter');
  const comment = page.getByRole('textbox', { name: 'Add a comment', exact: true });
  await expect(comment).toBeVisible();
  return { ...visit, comment, check: visit.chapter.at + '/notifications/preferences' };
}

async function handIn(page: Page, claim = true) {
  if (claim) await page.getByRole('button', { name: 'Claim task' }).press('Enter');
  const note = page.getByLabel('What you did', { exact: true });
  const links = page.getByLabel('Links to your work', { exact: true });
  await note.fill(noteText);
  await links.fill(evidence);
  return { note, links };
}

async function covered(page: Page) {
  await expect(page.getByRole('heading', { name: 'Hand in your work' })).toHaveCount(0);
  await expect(page.getByLabel('Add a comment', { exact: true })).toHaveCount(0);
  const values = await page
    .locator('input, textarea')
    .evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
  for (const value of [noteText, evidence, commentText]) expect(values).not.toContain(value);
  await expect(page.getByLabel('Links to your work', { exact: true })).toHaveCount(0);
}

test('Home restores hand-in fields and continued comment typing after member verification @phone', async ({
  page,
}) => {
  const { check, comment } = await taskFromHome(page);
  const { note, links } = await handIn(page);
  await comment.fill(commentText);
  await comment.evaluate((field: HTMLTextAreaElement) => {
    field.setSelectionRange(12, 19, 'backward');
  });
  await returnToMemberTab(page, {
    url: check,
    covered: () => covered(page),
    afterRelease: async () => {
      await expect(note).toHaveValue(noteText);
      await expect(links).toHaveValue(evidence);
      await expect(comment).toBeFocused();
      expect(
        await comment.evaluate((field: HTMLTextAreaElement) => [
          field.selectionStart,
          field.selectionEnd,
          field.selectionDirection,
        ]),
      ).toEqual([12, 19, 'backward']);
    },
  });
  await page.keyboard.type('sign-in');
  await expect(comment).toHaveValue('Prepare the sign-in table.');

  await links.focus();
  await links.evaluate((field: HTMLTextAreaElement) => {
    field.setSelectionRange(5, 5);
  });
  await returnToMemberTab(page, {
    url: check,
    covered: () => covered(page),
    afterRelease: () => expect(links).toBeFocused(),
  });
  await page.keyboard.type('X');
  await expect(links).toHaveValue(evidence.replace('https:', 'httpsX:'));
});

for (const member of ['original recipient', 'replacement account'] as const) {
  test(`the bell’s task editor on a tab return for the ${member} @phone`, async ({ page }) => {
    const { chapter, list, url } = await inbox(page);
    await page.goto('/' + chapter.slug + '/home');
    await page
      .getByRole('banner')
      .getByRole('link', { name: /^Notifications/ })
      .press('Enter');
    await expect(page).toHaveURL(url);
    let reads = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/read')) reads++;
    });
    const title = 'Prepare the welcome table';
    await list.getByRole('link').filter({ hasText: title }).press('Enter');
    await expect(page).toHaveURL(/\/task\/[^/]+$/);
    const { note, links } = await handIn(page);
    await note.focus();
    await note.evaluate((field: HTMLTextAreaElement) => {
      field.setSelectionRange(2, 10, 'backward');
    });
    const titleOnPage = page.getByRole('heading', { name: title, exact: true });
    const coverRecord = async () => {
      await expect(titleOnPage).toHaveCount(0);
      await covered(page);
    };
    await returnToMemberTab(page, {
      url: chapter.at + '/notifications/preferences',
      covered: coverRecord,
      ...(member === 'replacement account' && {
        switchAccount: async (other) => {
          await chapter.signInAs('greta');
          await other.goto('/' + chapter.slug + '/home');
        },
      }),
      afterRelease: async () => {
        if (member === 'replacement account') {
          await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
          await coverRecord();
        } else {
          await expect(note).toHaveValue(noteText);
          await expect(links).toHaveValue(evidence);
          await expect(note).toBeFocused();
          expect(
            await note.evaluate((field: HTMLTextAreaElement) => [
              field.selectionStart,
              field.selectionEnd,
              field.selectionDirection,
            ]),
          ).toEqual([2, 10, 'backward']);
          await page.keyboard.type('painted');
          await expect(note).toHaveValue('I painted the welcome signs.');
        }
      },
    });
    expect(reads).toBe(1);
  });
}

test('a direct task address preserves the selected comment across a tab return @phone', async ({
  page,
}) => {
  const { chapter, comment } = await taskFromHome(page);
  const address = page.url();
  await page.goto('about:blank');
  await page.goto(address);
  await comment.fill(commentText);
  await comment.evaluate((field: HTMLTextAreaElement) => {
    field.setSelectionRange(12, 19);
  });
  await returnToMemberTab(page, {
    url: chapter.at + '/notifications/count',
    covered: () => expect(page).toHaveURL(address),
  });
  await expect(comment).toBeFocused();
  await page.keyboard.type('sign-in');
  await expect(comment).toHaveValue('Prepare the sign-in table.');
});

test('a temporary verification failure keeps the draft for retry and respects a deliberately focused bell @phone', async ({
  page,
}) => {
  const { check } = await taskFromHome(page);
  const { note, links } = await handIn(page);
  const retry = page.getByRole('button', { name: 'Try again' });
  await returnToMemberTab(page, {
    url: check,
    verificationStatus: 503,
    covered: () => covered(page),
    afterRelease: () => expect(retry).toBeVisible(),
  });
  await covered(page);
  await retry.press('Enter');
  await expect(links).toBeFocused();
  await expect(note).toHaveValue(noteText);
  const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
  await returnToMemberTab(page, {
    url: check,
    covered: () => covered(page),
    whileHeld: () => bell.focus(),
    afterRelease: () => expect(links).toHaveValue(evidence),
  });
  await expect(bell).toBeFocused();
});

for (const denial of ['replaced', 'signed out', 'removed'] as const) {
  test(
    'a private hand-in stays covered when the original member is ' + denial + ' @phone',
    async ({ page, browser }) => {
      const visit = await taskFromHome(page, denial === 'removed' ? 'offline removal' : undefined);
      const actor = await browser.newContext({ storageState: visit.lead });
      let earlier: Awaited<ReturnType<typeof holdMemberResponse>> | undefined;
      try {
        const { note, links } = await handIn(page);
        await visit.comment.fill(commentText);
        if (denial === 'replaced') {
          earlier = await holdMemberResponse(page, visit.check, 'GET');
          await page.evaluate(() => {
            window.dispatchEvent(new Event('blur'));
            window.dispatchEvent(new Event('focus'));
          });
          expect(await earlier.held).toBe(200);
          earlier.letNewThrough();
        }
        await returnToMemberTab(page, {
          url: visit.check,
          covered: () => covered(page),
          switchAccount: async (other) => {
            if (denial === 'replaced') {
              await visit.chapter.signInAs('greta');
              await other.goto('/' + visit.chapter.slug + '/home');
            } else await endAccess(other, actor.request, visit, denial);
          },
        });
        await expect(
          page.getByRole(denial === 'replaced' ? 'button' : 'link', {
            name:
              denial === 'replaced'
                ? 'Reload page'
                : denial === 'removed'
                  ? 'View chapter access'
                  : 'Sign in again',
          }),
        ).toBeVisible();
        if (earlier) {
          earlier.release();
          await earlier.delivered;
          await page.evaluate(() => new Promise(requestAnimationFrame));
        }
        await covered(page);
        if (denial === 'replaced') {
          // The rejected identity released the old ephemeral form, even on a later verified return.
          await returnToMemberTab(page, {
            url: visit.check,
            switchAccount: () => visit.chapter.signInAs('nora'),
            covered: () => covered(page),
            afterRelease: async () => {
              await expect(note).toHaveValue('');
              await expect(links).toHaveValue('');
            },
          });
        }
      } finally {
        await earlier?.remove();
        await actor.close();
      }
    },
  );
}

test('an already claimed task keeps the hand-in through a task list failure and retry @phone', async ({
  page,
}) => {
  const { chapter } = await inbox(page);
  const title = 'Prepare the welcome table';
  const task = (await chapter.kept()).tasks.find((item) => item.title === title);
  if (!task) throw new Error('Missing mentioned task');
  await chapter.send('POST', chapter.at + '/tasks/' + task.id + '/claim');
  await page.goto('/' + chapter.slug + '/home');
  await page
    .getByRole('list', { name: 'Notifications' })
    .getByRole('link')
    .filter({ hasText: title })
    .press('Enter');
  const { note, links } = await handIn(page, false);
  const board = await holdMemberResponse(page, chapter.at + '/tasks', 'GET', { status: 503 });
  try {
    await returnToMemberTab(page, {
      url: chapter.at + '/notifications/preferences',
      covered: () => covered(page),
      afterRelease: async () => {
        expect(await board.held).toBe(200);
        board.release();
        await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
      },
    });
    const taskAddress = page.url();
    await page.getByRole('link', { name: 'Home', exact: true }).press('Enter');
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('button', { name: 'Stay' })).toBeFocused();
    await expectNoAccessibilityViolations(page);
    await sheet.getByRole('button', { name: 'Stay' }).press('Enter');
    await expect(page).toHaveURL(taskAddress);
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(note).toHaveValue(noteText);
    await expect(links).toHaveValue(evidence);
  } finally {
    await board.remove();
  }
});

test('a withdrawn comment stays out of the returning task while activity is being refreshed @phone', async ({
  page,
  browser,
}) => {
  const { chapter, check, comment, lead } = await taskFromHome(page);
  const task = new URL(page.url()).pathname.split('/').at(-1);
  if (!task) throw new Error('Missing task destination');
  const base = chapter.at + '/tasks/' + task;
  const items = activitySchema.parse(await (await chapter.send('GET', base + '/activity')).json());
  const posted = items.activity.find((row) => row.kind === 'comment');
  if (!posted) throw new Error('Missing posted mention');
  const prior = page.getByRole('list', { name: 'Activity' }).getByText(/Thanks @Nora Example/);
  await expect(prior).toBeVisible();
  const remaining = page.getByText('Approved table layout.', { exact: true });
  await chapter.send('POST', base + '/comments', { body: 'Approved table layout.' }, 201);
  await expect(remaining).toBeVisible();
  await comment.fill(commentText);
  const actor = await browser.newContext({ storageState: lead });
  const rows = await holdMemberResponse(page, base + '/activity', 'GET', { beforeCommit: true });
  try {
    await returnToMemberTab(page, {
      url: check,
      switchAccount: async () => {
        expect(
          (
            await actor.request.delete(base + '/comments/' + posted.id, { headers: ownPage() })
          ).status(),
        ).toBe(204);
      },
      covered: () => expect(comment).toHaveCount(0),
      afterRelease: async () => {
        await rows.held;
        await expect(comment).toHaveValue(commentText);
        await expect(prior).toHaveCount(0);
        rows.release();
        await expect(remaining).toBeVisible();
      },
    });
    await expect(prior).toHaveCount(0);
    await expect(comment).toBeFocused();
  } finally {
    await rows.remove();
    await actor.close();
  }
});

test('a departing task holder’s claim toast leaves the replacement recovery @phone', async ({
  page,
}) => {
  const { chapter, check } = await taskFromHome(page);
  await page.getByRole('button', { name: 'Claim task' }).press('Enter');
  const claimed = page.getByText('Task claimed.', { exact: true });
  await expect(claimed).toBeVisible();
  await claimed.hover();
  await returnToMemberTab(page, {
    url: check,
    switchAccount: () => chapter.signInAs('greta'),
    covered: () => expect(page.getByLabel('What you did', { exact: true })).toHaveCount(0),
    afterRelease: () => expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible(),
  });
  // Observe the account transition itself, before the normal toast expiry.
  expect(await claimed.count()).toBe(0);
});

for (const outcome of ['already shown', 'checking', 'retry', 'denied', 'verified'] as const) {
  test(
    'named assignment feedback stays with its visit when ' + outcome + ' @phone',
    async ({ page }) => {
      const { chapter, check, comment } = await taskFromHome(page, 'coordinator');
      const status = page
        .getByRole('status')
        .filter({ hasText: 'Assigned to ' + names.greta + '.' });
      const write =
        outcome === 'already shown'
          ? undefined
          : await holdMemberResponse(page, '**/tasks/*/assign', 'POST');
      const settle = async () => {
        if (write) {
          write.release();
          await write.delivered;
          await page.evaluate(async () => {
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
          });
        }
        expect(await status.count()).toBe(0);
      };
      try {
        await page.getByLabel('Assign to', { exact: true }).selectOption({ label: names.greta });
        await page.getByRole('button', { name: 'Assign', exact: true }).press('Enter');
        if (write) expect(await write.held).toBe(200);
        else {
          await expect(status).toBeVisible();
          await status.hover();
        }
        await returnToMemberTab(page, {
          url: check,
          ...(outcome === 'retry' && { verificationStatus: 503 }),
          ...(outcome === 'denied' && { switchAccount: () => chapter.signInAs('greta') }),
          covered: async () => {
            await expect(comment).toHaveCount(0);
            expect(await status.count()).toBe(0);
          },
          ...(outcome === 'checking' && { whileHeld: settle }),
          afterRelease: async () => {
            if (outcome === 'retry' || outcome === 'denied') {
              await expect(
                page.getByRole('button', {
                  name: outcome === 'retry' ? 'Try again' : 'Reload page',
                }),
              ).toBeVisible();
            } else await expect(comment).toBeVisible();
            await settle();
          },
        });
        if (outcome === 'verified') {
          // A later action from this verified record can still confirm its own result.
          await page
            .getByRole('textbox', { name: 'Why you take it back' })
            .fill('Rotate the welcome shift.');
          await page.getByRole('button', { name: 'Give back' }).press('Enter');
          await expect(
            page.getByRole('status').filter({ hasText: 'Task given back.' }),
          ).toBeVisible();
        }
      } finally {
        await write?.remove();
      }
    },
  );
}

for (const focus of ['editor', 'bell', 'replacement'] as const) {
  test('a refreshed inline comment edit respects the ' + focus + ' @phone', async ({ page }) => {
    const { chapter, check, comment } = await taskFromHome(page);
    const posted = 'Approved table layout.';
    await comment.fill(posted);
    await page.getByRole('button', { name: 'Add comment' }).press('Enter');
    const row = page.getByRole('listitem').filter({ hasText: posted });
    await row.getByRole('button', { name: 'Edit', exact: true }).press('Enter');
    const editor = page.getByRole('textbox', { name: 'Edit your comment' });
    await editor.fill(commentText);
    await editor.evaluate((field: HTMLTextAreaElement) => {
      field.setSelectionRange(12, 19, 'backward');
    });
    const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
    const rows = await holdMemberResponse(page, '**/tasks/*/activity', 'GET', {
      beforeCommit: true,
    });
    try {
      await returnToMemberTab(page, {
        url: check,
        ...(focus === 'replacement' && { switchAccount: () => chapter.signInAs('greta') }),
        covered: () => expect(editor).toHaveCount(0),
        ...(focus === 'bell' && { whileHeld: () => bell.focus() }),
        afterRelease: async () => {
          if (focus === 'replacement') {
            await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
            await expect(editor).toHaveCount(0);
            return;
          }
          await rows.held;
          await expect(editor).toHaveCount(0);
          await expect(page.getByText(posted, { exact: true })).toHaveCount(0);
          rows.release();
          await expect(editor).toHaveValue(commentText);
        },
      });
      if (focus === 'editor') {
        await expect(editor).toBeFocused();
        expect(
          await editor.evaluate((field: HTMLTextAreaElement) => [
            field.selectionStart,
            field.selectionEnd,
            field.selectionDirection,
          ]),
        ).toEqual([12, 19, 'backward']);
        await page.keyboard.type('sign-in');
        await expect(editor).toHaveValue('Prepare the sign-in table.');
      } else if (focus === 'bell') await expect(bell).toBeFocused();
    } finally {
      await rows.remove();
    }
  });
}

async function openCommentEditor(page: Page) {
  const { chapter, check, comment } = await taskFromHome(page);
  const posted = 'The table layout is ready.';
  await comment.fill(posted);
  await page.getByRole('button', { name: 'Add comment' }).press('Enter');
  await page
    .getByRole('listitem')
    .filter({ hasText: posted })
    .getByRole('button', { name: 'Edit', exact: true })
    .press('Enter');
  return { chapter, check, editor: page.getByRole('textbox', { name: 'Edit your comment' }) };
}

for (const draft of ['', commentText]) {
  test(
    'retains a memory-only inline edit ' + (draft ? 'with text' : 'when empty') + ' @phone',
    async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('Storage unavailable', 'SecurityError');
          },
        });
      });
      const { check, editor } = await openCommentEditor(page);
      await editor.fill(draft);
      await returnToMemberTab(page, {
        url: check,
        covered: () => expect(editor).toHaveCount(0),
        afterRelease: () => expect(editor).toHaveValue(draft),
      });
      await expect(editor).toBeFocused();
    },
  );
}

for (const focus of ['editor', 'bell'] as const) {
  test(
    'consecutive checks respect the ' + focus + ' during a pending row refresh @phone',
    async ({ page }) => {
      const { check, editor } = await openCommentEditor(page);
      await editor.fill(commentText);
      await editor.evaluate((field: HTMLTextAreaElement) => {
        field.setSelectionRange(12, 19, 'backward');
      });
      const rows = await holdMemberResponse(page, '**/tasks/*/activity', 'GET', {
        beforeCommit: true,
      });
      const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
      try {
        await returnToMemberTab(page, {
          url: check,
          covered: () => expect(editor).toHaveCount(0),
          afterRelease: async () => {
            await rows.held;
            await expect(editor).toHaveCount(0);
          },
        });
        if (focus === 'bell') await bell.focus();
        await returnToMemberTab(page, {
          url: check,
          covered: () => expect(editor).toHaveCount(0),
          afterRelease: async () => {
            rows.release();
            await expect(editor).toHaveValue(commentText);
          },
        });
        if (focus === 'bell') await expect(bell).toBeFocused();
        else {
          await expect(editor).toBeFocused();
          expect(
            await editor.evaluate((field: HTMLTextAreaElement) => [
              field.selectionStart,
              field.selectionEnd,
              field.selectionDirection,
            ]),
          ).toEqual([12, 19, 'backward']);
          await page.keyboard.type('sign-in');
          await expect(editor).toHaveValue('Prepare the sign-in table.');
        }
      } finally {
        await rows.remove();
      }
    },
  );
}

for (const outcome of ['checking', 'retry', 'already open', 'changed'] as const) {
  test(
    'the unsaved-work sheet protects the hand-in while ' + outcome + ' @phone',
    async ({ page }) => {
      const { check, chapter } = await taskFromHome(page);
      const { note, links } = await handIn(page);
      const home = page.getByRole('link', { name: 'Home', exact: true });
      const sheet = page.getByRole('dialog', { name: 'Leave without saving?' });
      const stay = sheet.getByRole('button', { name: 'Stay' });
      const homeControl = await home.elementHandle();
      const modal = async () => {
        await expect(stay).toBeFocused();
        await expect(sheet).toHaveJSProperty('open', true);
        expect(await sheet.evaluate((dialog) => dialog.matches(':modal'))).toBe(true);
        await homeControl.evaluate((link) => {
          (link as HTMLElement).focus();
        });
        await expect(stay).toBeFocused();
      };
      if (outcome === 'already open') {
        await note.focus();
        await note.evaluate((field: HTMLTextAreaElement) => {
          field.setSelectionRange(2, 10, 'backward');
        });
        await page.evaluate(() => {
          history.back();
        });
        await modal();
      } else if (outcome === 'changed') {
        await home.press('Enter');
        await modal();
      }
      await returnToMemberTab(page, {
        url: check,
        ...(outcome === 'retry' && { verificationStatus: 503 }),
        ...(outcome === 'changed' && { switchAccount: () => chapter.signInAs('greta') }),
        covered: () => covered(page),
        whileHeld: async () => {
          if (outcome === 'checking') await home.press('Enter');
          if (outcome === 'checking' || outcome === 'already open') await modal();
          if (outcome === 'changed') {
            // An independent shell read can already have confirmed the replacement.
            const reload = page.getByRole('button', { name: 'Reload page' });
            await expect(stay.or(reload)).toBeVisible();
          }
        },
        afterRelease: async () => {
          if (outcome === 'changed') {
            await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
            await expect(sheet).toHaveCount(0);
            return;
          }
          if (outcome === 'retry') {
            await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
            await home.press('Enter');
          }
          await modal();
          await stay.press('Enter');
          if (outcome === 'retry')
            await page.getByRole('button', { name: 'Try again' }).press('Enter');
          await expect(note).toHaveValue(noteText);
          await expect(links).toHaveValue(evidence);
          if (outcome === 'already open') {
            await expect(note).toBeFocused();
            expect(
              await note.evaluate((field: HTMLTextAreaElement) => [
                field.selectionStart,
                field.selectionEnd,
                field.selectionDirection,
              ]),
            ).toEqual([2, 10, 'backward']);
            await page.keyboard.type('printed');
            await expect(note).toHaveValue('I printed the welcome signs.');
          }
        },
      });
    },
  );
}

test('a late inline save preserves the newer edit @phone', async ({ page, isMobile }) => {
  const { editor } = await openCommentEditor(page);
  const write = await holdMemberResponse(page, '**/tasks/*/comments/*', 'PUT');
  try {
    await editor.fill('First revision.');
    await page.getByRole('button', { name: 'Save', exact: true }).press('Enter');
    expect(await write.held).toBe(200);
    await editor.fill('Second revision.');
    write.release();
    await write.delivered;
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
    await expect(editor).toHaveValue('Second revision.');
    const receipt = page.getByRole('status').getByText(/edit saved/i);
    await expect(receipt).toBeVisible();
    for (const width of isMobile ? [320, 390] : [1440]) {
      await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
      const bounds = await receipt.evaluate((label) => {
        const range = document.createRange();
        range.selectNodeContents(label);
        const line = range.getBoundingClientRect();
        const slot = label.getBoundingClientRect();
        return {
          text: line.width,
          available: Math.min(slot.right, innerWidth) - Math.max(slot.left, 0),
          left: line.left,
          right: line.right,
          slotLeft: Math.max(slot.left, 0),
          slotRight: Math.min(slot.right, innerWidth),
        };
      });
      expect(bounds.text).toBeLessThanOrEqual(bounds.available);
      expect(bounds.left).toBeGreaterThanOrEqual(bounds.slotLeft);
      expect(bounds.right).toBeLessThanOrEqual(bounds.slotRight);
    }
    await expect(receipt).toHaveText('Edit saved. Save new edits.');
  } finally {
    await write.remove();
  }
});

test('the verified inline editor retains its pending save until the first write settles @phone', async ({
  page,
}) => {
  const { check, editor } = await openCommentEditor(page);
  const first = await holdMemberResponse(page, '**/tasks/*/comments/*', 'PUT', {
    beforeCommit: true,
  });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  try {
    await editor.fill('First revision.');
    const original = await editor.elementHandle();
    await save.press('Enter');
    await first.held;
    await returnToMemberTab(page, {
      url: check,
      covered: () => expect(editor).toHaveCount(0),
      afterRelease: () => expect(editor).toHaveValue('First revision.'),
    });
    expect(await editor.evaluate((field, old) => field === old, original)).toBe(false);
    await editor.fill('Second revision.');
    await expect(save).toBeDisabled();
    first.release();
    await first.delivered;
    await expect(save).toBeEnabled();
    await expect(editor).toHaveValue('Second revision.');
    await save.press('Enter');
    await expect(editor).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Second revision.', { exact: true })).toBeVisible();
  } finally {
    await first.remove();
  }
});

for (const action of ['Save', 'Cancel'] as const) {
  for (const elsewhere of [false, true]) {
    test(
      'the verified inline editor restores ' +
        action +
        (elsewhere ? ' only if focus stayed' : '') +
        ' @phone',
      async ({ page }) => {
        const { check, editor } = await openCommentEditor(page);
        const button = page.getByRole('button', { name: action, exact: true });
        const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
        await button.focus();
        await expect(button).toBeFocused();
        const original = await button.elementHandle();
        await returnToMemberTab(page, {
          url: check,
          covered: () => expect(editor).toHaveCount(0),
          ...(elsewhere && { whileHeld: () => bell.focus() }),
          afterRelease: () => expect(editor).toBeVisible(),
        });
        expect(await button.evaluate((newButton, old) => newButton === old, original)).toBe(false);
        await expect(elsewhere ? bell : button).toBeFocused();
      },
    );
  }
}

for (const action of ['comment', 'hand-in'] as const) {
  for (const retired of [false, true]) {
    test(
      'the verified write handles a ' +
        (retired ? 'retired ' : 'current ') +
        action +
        ' refusal @phone',
      async ({ page }) => {
        const { chapter, comment, check } = await taskFromHome(page);
        const { note, links } = await handIn(page);
        await comment.fill(commentText);
        const target = action === 'comment' ? '**/tasks/*/comments' : '**/tasks/*/submit';
        const write = await holdMemberResponse(page, target, 'POST', { refuseBeforeCommit: 412 });
        const incoming = page.waitForRequest(target);
        try {
          await page
            .getByRole('button', { name: action === 'comment' ? 'Add comment' : 'Send for review' })
            .press('Enter');
          await write.held;
          const sent = await incoming;
          if (retired)
            await returnToMemberTab(page, {
              url: check,
              covered: () => covered(page),
              afterRelease: () => expect(note).toHaveValue(noteText),
            });
          write.release();
          await write.delivered;
          if (retired) {
            await page.evaluate(async () => {
              await new Promise(requestAnimationFrame);
              await new Promise(requestAnimationFrame);
            });
            await expect(note).toHaveValue(noteText);
            await expect(links).toHaveValue(evidence);
            await expect(comment).toHaveValue(commentText);
          } else {
            await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
            await covered(page);
          }
          const me = meSchema.parse(await (await page.request.get(chapter.at + '/me')).json());
          expect(await sent.headerValue('x-expected-member')).toBe(me.member.id);
        } finally {
          await write.remove();
        }
      },
    );
  }
}

test('the verified inline editor handles a missing comment and invalid input locally @phone', async ({
  page,
}) => {
  const { editor } = await openCommentEditor(page);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await editor.fill('');
  await save.press('Enter');
  await expect(page.getByText('Write a comment.', { exact: true })).toBeVisible();
  await expect(editor).toBeFocused();
  await editor.fill('Ready for the next shift.');
  await page.route('**/tasks/*/comments/*', (route) => route.fulfill({ status: 404 }));
  await save.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'That comment is gone.' })).toBeVisible();
  await expect(editor).toHaveValue('Ready for the next shift.');
});

test('the verified comment editor covers a real member mismatch without a tab return @phone', async ({
  page,
}) => {
  const { chapter, editor } = await openCommentEditor(page);
  const { note, links } = await handIn(page);
  const me = meSchema.parse(await (await page.request.get(chapter.at + '/me')).json());
  await editor.fill('Updated table layout.');
  await chapter.signInAs('greta');
  const reply = page.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().includes('/comments/'),
  );
  await page.getByRole('button', { name: 'Save', exact: true }).press('Enter');
  const answered = await reply;
  expect(await answered.request().headerValue('x-expected-member')).toBe(me.member.id);
  expect(answered.status()).toBe(412);
  await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
  await expect(editor).toHaveCount(0);
  await expect(note).toHaveCount(0);
  await expect(links).toHaveCount(0);
});

test('the verified write recognizes a signed-out member on a current refusal @phone', async ({
  page,
}) => {
  const { comment } = await taskFromHome(page);
  await handIn(page);
  await comment.fill(commentText);
  await page.route('**/tasks/*/comments', (route) => route.fulfill({ status: 401 }));
  await page.getByRole('button', { name: 'Add comment' }).press('Enter');
  await expect(page.getByRole('link', { name: 'Sign in again' })).toBeVisible();
  await covered(page);
});

for (const action of ['comment', 'hand-in'] as const) {
  test(
    'an ambiguous ' + action + ' refusal waits for verified local feedback @phone',
    async ({ page }) => {
      const { check, comment, member } = await taskFromHome(page);
      const { note, links } = await handIn(page);
      await comment.fill(commentText);
      const isComment = action === 'comment';
      const path = isComment ? '**/tasks/*/comments' : '**/tasks/*/submit';
      const write = await holdMemberResponse(page, path, 'POST', {
        refuseBeforeCommit: isComment ? 404 : 403,
      });
      const verify = await holdMemberResponse(page, check, 'GET', isComment ? { status: 503 } : {});
      const feedback = page.getByText(
        isComment ? 'That comment is gone.' : 'It changed meanwhile. Check it.',
        {
          exact: true,
        },
      );
      try {
        await page
          .getByRole('button', { name: isComment ? 'Add comment' : 'Send for review' })
          .press('Enter');
        await write.held;
        const request = page.waitForRequest(check).catch(() => undefined);
        write.release();
        await write.delivered;
        await covered(page);
        expect(await (await request)?.headerValue('x-expected-member')).toBe(member.id);
        await verify.held;
        await expect(feedback).toHaveCount(0);
        verify.release();
        if (isComment) {
          const retry = page.getByRole('button', { name: 'Try again' });
          await expect(retry).toBeVisible();
          await covered(page);
          await expect(feedback).toHaveCount(0);
          await retry.press('Enter');
        }
        await expect(feedback).toBeVisible();
        await expect(note).toHaveValue(noteText);
        await expect(links).toHaveValue(evidence);
        await expect(comment).toHaveValue(commentText);
      } finally {
        await write.remove();
        await verify.remove();
      }
    },
  );
}

for (const elsewhere of [false, true]) {
  test(
    'keyboard refusal respects ' + (elsewhere ? 'the bell' : 'recovery') + ' @phone',
    async ({ page }) => {
      const { editor } = await openCommentEditor(page);
      await editor.fill(commentText);
      const save = page.getByRole('button', { name: 'Save', exact: true });
      const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
      const write = await holdMemberResponse(page, '**/tasks/*/comments/*', 'PUT', {
        refuseBeforeCommit: 412,
      });
      try {
        await save.press('Enter');
        await write.held;
        if (elsewhere) await bell.focus();
        write.release();
        await expect(page.getByRole('button', { name: 'Reload page' })).toBeVisible();
        await expect(editor).toHaveCount(0);
        const focus = elsewhere
          ? bell
          : page.getByRole('heading', { name: 'This notification could not be opened' });
        await expect(focus).toBeFocused();
        expect(await focus.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
      } finally {
        await write.remove();
      }
    },
  );
}

test('a retired ambiguous reply leaves the newly verified hand-in alone @phone', async ({
  page,
}) => {
  const { check, comment } = await taskFromHome(page);
  const { note } = await handIn(page);
  await comment.fill(commentText);
  const write = await holdMemberResponse(page, '**/tasks/*/comments', 'POST', {
    refuseBeforeCommit: 404,
  });
  try {
    await page.getByRole('button', { name: 'Add comment' }).press('Enter');
    await write.held;
    await returnToMemberTab(page, {
      url: check,
      covered: () => covered(page),
      afterRelease: () => expect(note).toHaveValue(noteText),
    });
    const reads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === check) reads.push(request.url());
    });
    write.release();
    await write.delivered;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(note).toHaveValue(noteText);
    await expect(comment).toHaveValue(commentText);
    await expect(page.getByText('That comment is gone.')).toHaveCount(0);
    expect(reads).toEqual([]);
  } finally {
    await write.remove();
  }
});

test('a seeded chapter removal releases the hand-in after its bound verification @phone', async ({
  page,
  browser,
}) => {
  const visit = await taskFromHome(page, 'offline removal');
  const actor = await browser.newContext({ storageState: visit.lead });
  await handIn(page);
  const write = await holdMemberResponse(page, '**/tasks/*/submit', 'POST', {
    beforeFirstFetch: () => endAccess(page, actor.request, visit, 'removed'),
  });
  const check = await holdMemberResponse(page, visit.check, 'GET');
  try {
    await page.getByRole('button', { name: 'Send for review' }).press('Enter');
    expect(await write.held).toBe(404);
    write.release();
    await covered(page);
    expect(await check.held).toBe(404);
    check.release();
    await expect(page.getByRole('link', { name: 'View chapter access' })).toBeVisible();
    await covered(page);
    await page.getByRole('link', { name: 'Home', exact: true }).press('Enter');
    await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toHaveCount(0);
  } finally {
    await write.remove();
    await check.remove();
    await actor.close();
  }
});

test('a second ambiguous write needs a newer member check @phone', async ({ page }) => {
  const { comment, check } = await taskFromHome(page);
  const { note } = await handIn(page);
  await comment.fill(commentText);
  const post = await holdMemberResponse(page, '**/tasks/*/comments', 'POST', {
    refuseBeforeCommit: 404,
  });
  const submit = await holdMemberResponse(page, '**/tasks/*/submit', 'POST', {
    refuseBeforeCommit: 403,
  });
  const earlier = await holdMemberResponse(page, check, 'GET');
  let later: typeof earlier | undefined;
  try {
    await page.getByRole('button', { name: 'Add comment' }).press('Enter');
    await post.held;
    await page.getByRole('button', { name: 'Send for review' }).press('Enter');
    await submit.held;
    post.release();
    expect(await earlier.held).toBe(200);
    await covered(page);
    earlier.letNewThrough();
    later = await holdMemberResponse(page, check, 'GET');
    const request = page.waitForRequest(check, { timeout: 5000 }).catch(() => undefined);
    submit.release();
    expect(await request).toBeDefined();
    expect(await later.held).toBe(200);
    earlier.release();
    await earlier.delivered;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await covered(page);
    await expect(page.getByText('That comment is gone.')).toHaveCount(0);
    later.release();
    await expect(note).toHaveValue(noteText);
    await expect(page.getByText('It changed meanwhile. Check it.')).toBeVisible();
    await expect(page.getByText('That comment is gone.')).toBeVisible();
  } finally {
    await post.remove();
    await submit.remove();
    await earlier.remove();
    await later?.remove();
  }
});

test('an ambiguous refusal verifies the chapter even without its browser receipt @phone', async ({
  page,
}) => {
  const { comment, check } = await taskFromHome(page);
  await comment.fill(commentText);
  await page.evaluate(() => {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('notification-read:')) sessionStorage.removeItem(key);
    }
  });
  await page.route('**/tasks/*/comments', (route) => route.fulfill({ status: 404 }));
  const verify = await holdMemberResponse(page, check, 'GET');
  try {
    const request = page.waitForRequest(check, { timeout: 5000 }).catch(() => undefined);
    await page.getByRole('button', { name: 'Add comment' }).press('Enter');
    expect(await request).toBeDefined();
    await verify.held;
    await expect(comment).toHaveCount(0);
    verify.release();
    await expect(comment).toHaveValue(commentText);
    await expect(page.getByText('That comment is gone.')).toBeVisible();
  } finally {
    await verify.remove();
  }
});
