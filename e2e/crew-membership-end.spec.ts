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
