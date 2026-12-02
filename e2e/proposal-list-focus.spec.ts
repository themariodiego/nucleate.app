import { expect, type Page } from '@playwright/test';
import { proposalListSchema } from '@nucleate/shared';
import { desktop } from '../scripts/lib/screens.mjs';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { fillProposal } from './support/proposals';

const url = '/api/c/alpha/proposals';
const workshop =
  'Volunteer workshop for planning collaborative research projects across chapter teams';

async function prepareLongList(page: Page) {
  const list = proposalListSchema.parse(await (await page.request.get(url)).json());
  const existing = new Set(list.proposals.map((proposal) => proposal.id));
  for (let index = 1; index <= 18; index++) {
    const id = '00000046-0000-4000-8000-' + String(index).padStart(12, '0');
    if (existing.has(id)) continue;
    const response = await page.request.post(url, {
      headers: { Origin: new URL(page.url()).origin },
      data: {
        id,
        expectedMember: list.memberId,
        title: `${workshop} ${index}`,
        goal: 'Plan a project together.',
        audience: 'Volunteers',
        roughDate: '2027-03-12',
        needs: 'A meeting room',
        budgetMinor: 0,
        currency: list.currency,
      },
    });
    expect(response.status()).toBe(204);
  }
}

for (const flow of ['return', 'receipt', 'choose another control'] as const) {
  test(`The keyboard stays visible after ${flow} on a long private proposal list @phone`, async ({
    page,
    as,
  }, testInfo) => {
    if (testInfo.project.name === 'verify') await page.setViewportSize(desktop.viewport);
    await as('alpha.member3');
    await page.goto('/alpha/events');
    await prepareLongList(page);
    if (flow === 'receipt') await fillProposal(page, true);
    const write =
      flow === 'receipt'
        ? await holdMemberResponse(page, url, 'POST', { beforeCommit: true })
        : undefined;
    if (write) {
      await page.getByRole('button', { name: 'Submit proposal' }).press('Enter');
      await write.held;
    }
    await page.getByRole('link', { name: 'Your proposals' }).press('Enter');
    const list = page.getByRole('list', { name: 'Your proposals' });
    await expect(list.getByText(`${workshop} 18`, { exact: true })).toBeVisible();
    const create = page.getByRole('link', { name: 'Propose an event', exact: true });
    await create.focus();
    await expect(create).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(500);
    const covered = async () => {
      await expect(list).toHaveCount(0);
      await expect(page.getByText(workshop, { exact: false })).toHaveCount(0);
      expect(
        await page
          .locator('main [aria-busy]')
          .evaluate((element) => element.getBoundingClientRect().height < innerHeight),
      ).toBe(true);
    };
    const home = page.getByRole('link', { name: 'Home', exact: true });
    let chosenScroll = 0;
    if (write) {
      const refreshed = await holdMemberResponse(page, url, 'GET');
      write.release();
      await write.delivered;
      await refreshed.held;
      try {
        await covered();
      } finally {
        await refreshed.remove();
      }
    } else {
      await returnToMemberTab(page, {
        url,
        covered,
        whileHeld: async () => {
          if (flow === 'choose another control') {
            await home.focus();
            chosenScroll = await page.evaluate(() => scrollY);
          }
        },
      });
    }
    await expect(list).toBeVisible();
    const destination = flow === 'choose another control' ? home : create;
    await expect(destination).toBeFocused();
    await expect(destination).toBeInViewport({ ratio: 1 });
    expect(
      await destination.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return element.contains(
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
        );
      }),
    ).toBe(true);
    if (flow === 'choose another control')
      expect(await page.evaluate(() => scrollY)).toBe(chosenScroll);
  });
}
