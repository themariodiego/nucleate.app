import { meSchema, proposalListSchema, type SettingsChange } from '@nucleate/shared';
import type { Page } from '@playwright/test';
import type { gammaWith } from './gamma';
export type Gamma = Awaited<ReturnType<typeof gammaWith>>;

export async function submit(gamma: Gamma, title: string, budgetMinor = 0) {
  await gamma.signInAs('carl');
  const { memberId } = proposalListSchema.parse(
    await (await gamma.send('GET', gamma.at + '/proposals')).json(),
  );
  const id = crypto.randomUUID();
  await gamma.send(
    'POST',
    gamma.at + '/proposals',
    {
      id,
      title,
      expectedMember: memberId,
      goal: 'Share volunteer skills',
      audience: 'Chapter volunteers',
      roughDate: '2028-04-15',
      needs: 'A meeting room',
      currency: 'DKK',
      budgetMinor,
    },
    204,
  );
  await gamma.signInAs('greta');
  return id;
}

export async function open(page: Page, gamma: Gamma, title: string, section = 'Review proposals') {
  await page.goto('/' + gamma.slug + '/events');
  await page.getByRole('link', { name: section, exact: true }).click();
  await page.getByRole('link', { name: title, exact: true }).click();
}
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export const editorId = async (gamma: Gamma) =>
  meSchema.parse(await (await gamma.send('GET', gamma.at + '/me')).json()).member.id;
export async function setBudget(
  gamma: Gamma,
  change: Pick<SettingsChange, 'currency' | 'budgetLimitMinor'>,
) {
  await gamma.send('PATCH', gamma.at + '/settings', {
    ...change,
    expectedMember: await editorId(gamma),
  });
}
