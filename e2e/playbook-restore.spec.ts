import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdAnswers } from './support/keyboard';

async function openComparison(page: Page) {
  const gamma = await gammaWith(page);
  const id = crypto.randomUUID();
  const api = `${gamma.at}/playbooks/${id}`;
  const path = `/${gamma.slug}/playbooks/${id}`;
  const content = { title: 'Welcome desk', category: 'Events', purpose: 'Open the room.' };
  await gamma.send('POST', gamma.at + '/playbooks', { id, content: { ...content, body: 'Hall.' } });
  await gamma.send('PUT', api, { base: 1, content: { ...content, body: 'Reception.' } });
  await gamma.send('PUT', api, { base: 2, content: { ...content, body: 'Atrium.' } });
  await page.goto(path + '/history');
  const earlier = page.getByRole('region', { name: 'Earlier version' });
  const later = page.getByRole('region', { name: 'Later version' });
  await earlier.getByRole('combobox').selectOption('1');
  await later.getByRole('combobox').selectOption('2');
  return { api, path, earlier, later };
}

for (const side of ['earlier', 'later'] as const) {
  test(`The ${side} restore survives changed selections, refusal and retry @phone`, async ({
    page,
  }) => {
    const comparison = await openComparison(page);
    const origin = comparison[side];
    const other = side === 'earlier' ? comparison.later : comparison.earlier;
    const version = side === 'earlier' ? 1 : 2;
    const button = origin.getByRole('button', { name: `Restore version ${version}` });
    const otherButton = other.getByRole('button');
    const chooser = origin.getByRole('combobox');
    const otherChooser = other.getByRole('combobox');
    const alert = origin.getByRole('alert');
    const requests: number[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith(comparison.api) && request.method() === 'PUT')
        requests.push((request.postDataJSON() as { restore: number }).restore);
    });
    const write = '**' + comparison.api;
    const refused = await holdAnswers(page, write);
    await button.press('Enter');
    await refused.requested;
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-busy', 'true');
    expect.soft(await otherButton.getAttribute('aria-busy')).toBeNull();
    await expect(otherButton).toBeDisabled();
    await otherButton.evaluate((element: HTMLButtonElement) => {
      element.click();
    });
    await chooser.focus();
    await chooser.press('End');
    await expect(chooser).toHaveValue('3');
    await expect(button).toHaveAttribute('aria-busy', 'true');
    refused.answer(false);
    await expect(alert).toContainText(new RegExp(`version ${version}`, 'i'));
    await expect(other.getByRole('alert')).toHaveCount(0);
    await expect(chooser).toBeFocused();
    await chooser.selectOption(String(version));
    await expect(alert).toBeVisible();
    expect(requests).toEqual([version]);

    const retry = await holdAnswers(page, write);
    await button.press('Enter');
    await retry.requested;
    await expect(alert).toHaveCount(0);
    await otherChooser.focus();
    await otherChooser.press('End');
    retry.answer(true);
    await expect(origin.getByRole('status')).toContainText(
      new RegExp(`version ${version}.*restored`, 'i'),
    );
    await expect(otherChooser).toBeFocused();
    await expect(otherChooser).toHaveValue('3');
    await otherChooser.selectOption('4');
    await expect(other.getByText(version === 1 ? 'Hall.' : 'Reception.')).toBeVisible();
    expect(requests).toEqual([version, version]);
  });
}

test('Opening the restored guide respects a focus move during the reader load @phone', async ({
  page,
}) => {
  const { api, path, earlier } = await openComparison(page);
  const write = await holdAnswers(page, '**' + api);
  const reader = await holdAnswers(page, '**' + api.slice(0, api.lastIndexOf('/')));
  const restore = earlier.getByRole('button', { name: 'Restore version 1' });
  await restore.press('Enter');
  await write.requested;
  write.answer(true);
  await reader.requested;
  const home = page.getByRole('link', { name: 'Home', exact: true }).first();
  await home.focus();
  reader.answer(true);
  await expect(page).toHaveURL(path);
  await expect(page.getByText('Hall.', { exact: true })).toBeVisible();
  await expect(home).toBeFocused();
});
