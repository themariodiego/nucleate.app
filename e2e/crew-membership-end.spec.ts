import { meSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { ownPage, names } from './support/gamma';
import { holdMemberResponse } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

for (const [who, status] of [
  ['carl', 'paused'],
  ['nora', 'removed'],
] as const) {
  test(`the open ${who === 'nora' ? 'owner budget and roster' : 'crew roster'} closes when membership is ${status} @phone`, async ({
    page,
    browser,
  }) => {
    const chapter = await wrapWorkshop(page, 'day');
    await chapter.signInAs('greta');
    const lead = await browser.newContext({ storageState: await page.context().storageState() });
    await chapter.visit(who);
    const check = page.getByRole('checkbox', { name: names.greta });
    await expect(check).toBeVisible();
    const budget = page.getByRole('button', { name: 'Add budget line' });
    if (who === 'nora') await expect(budget).toBeVisible();
    const member = meSchema.parse(
      await (await chapter.send('GET', chapter.at + '/me')).json(),
    ).member;
    const read = await holdMemberResponse(page, chapter.url, 'GET', { beforeCommit: true });
    try {
      expect(
        (
          await lead.request.patch(chapter.at + '/people/' + member.id, {
            headers: ownPage(),
            data: { status },
          })
        ).status(),
      ).toBe(200);
      await expect(check).toHaveCount(0);
      await expect(budget).toHaveCount(0);
      await read.held;
      read.release();
      await read.delivered;
      await expect(check).toHaveCount(0);
      await expect(budget).toHaveCount(0);
    } finally {
      await read.remove();
      await lead.close();
    }
  });
}

for (const status of ['paused', 'removed'] as const) {
  test(`the owner's open event detail covers signed-up names when membership is ${status} @phone`, async ({
    page,
    browser,
  }) => {
    const chapter = await wrapWorkshop(page, 'day');
    await chapter.signInAs('greta');
    const lead = await browser.newContext({ storageState: await page.context().storageState() });
    await chapter.signInAs('nora');
    await page.goto(chapter.event);
    const name = page.getByText(names.greta, { exact: true });
    await expect(page.getByRole('list', { name: 'Who signed up' })).toContainText(names.greta);
    const member = meSchema.parse(
      await (await chapter.send('GET', chapter.at + '/me')).json(),
    ).member;
    const verify = chapter.at + '/events/sample-workshop';
    const changeStatus = async (next: 'active' | 'paused' | 'removed') => {
      const response = await lead.request.patch(chapter.at + '/people/' + member.id, {
        headers: ownPage(),
        data: { status: next },
      });
      expect(response.status()).toBe(200);
    };
    const read = await holdMemberResponse(page, verify, 'GET', { beforeCommit: true });
    try {
      await changeStatus(status);
      await expect(name).toHaveCount(0);
      await read.held;
      read.release();
      await read.delivered;
      await expect(name).toHaveCount(0);
    } finally {
      await read.remove();
      if (status === 'paused') await changeStatus('active');
      await lead.close();
    }
    if (status === 'paused') {
      const renewed = await holdMemberResponse(page, verify, 'GET');
      try {
        await page.reload();
        await renewed.held;
        await expect(name).toHaveCount(0);
        renewed.release();
        await expect(name).toBeVisible();
      } finally {
        await renewed.remove();
      }
    }
  });
}
