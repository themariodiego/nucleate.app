import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { workshop } from './support/crew-workshop';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

test('private budget and draft stay absent during a held account check and late write @phone', async ({
  page,
}, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  const { visit, signInAs, at } = await workshop(page);
  const url = `${at}/events/crew-workshop/crew`;
  await visit('nora');
  await page.getByLabel('Budget item').fill('Private room invoice');
  await page.getByLabel('Planned (DKK)').fill('10');
  await page.getByLabel('Spent (DKK)').fill('8');
  const write = await holdMemberResponse(page, url, 'PUT');
  await page.getByRole('button', { name: 'Add budget line' }).press('Enter');
  await write.held;
  const covered = async () => {
    await expect(page.getByLabel('Budget item')).toHaveCount(0);
    await expect(page.getByText('Private room invoice', { exact: true })).toHaveCount(0);
    await expect(page.getByText('DKK 200.00 approved', { exact: true })).toHaveCount(0);
  };
  await returnToMemberTab(page, {
    url,
    switchAccount: () => signInAs('carl'),
    covered,
    whileHeld: async () => {
      write.release();
      await write.delivered;
      await covered();
    },
  });
  await expect(page.getByRole('link', { name: 'Reopen event' })).toBeVisible();
  await page.getByRole('link', { name: 'Reopen event' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Crew roles' })).toBeVisible();
  await expect(page.getByLabel('Budget item')).toHaveCount(0);
});

test('an ordinary focus return restores the owner’s field, selection and unsaved draft without browser storage @phone', async ({
  page,
}, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  const { visit, at } = await workshop(page);
  await visit('nora');
  await page.evaluate(() => {
    const unavailable = () => {
      throw Error('Storage unavailable');
    };
    Storage.prototype.getItem = unavailable;
    Storage.prototype.setItem = unavailable;
    Storage.prototype.removeItem = unavailable;
  });
  const item = page.getByLabel('Budget item');
  await item.fill('Room supplies');
  await item.evaluate((node: HTMLInputElement) => {
    node.setSelectionRange(2, 6, 'backward');
  });
  await returnToMemberTab(page, {
    url: `${at}/events/crew-workshop/crew`,
    covered: () => expect(item).toHaveCount(0),
  });
  await expect(item).toBeFocused();
  await expect(item).toHaveValue('Room supplies');
  expect(
    await item.evaluate((node: HTMLInputElement) => [
      node.selectionStart,
      node.selectionEnd,
      node.selectionDirection,
    ]),
  ).toEqual([2, 6, 'backward']);
});

test('a late role receipt keeps a newer role and the draft written in another tab @phone', async ({
  page,
}) => {
  const { visit, event, at } = await workshop(page);
  const url = `${at}/events/crew-workshop/crew`;
  await visit('nora');
  await page.getByLabel('Role name').fill('Room host');
  const write = await holdMemberResponse(page, url, 'PUT');
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await write.held;
  try {
    await returnToMemberTab(page, {
      url,
      covered: () => expect(page.getByLabel('Role name')).toHaveCount(0),
      switchAccount: async (other) => {
        await other.goto(event + '/crew');
        const name = other.getByLabel('Role name');
        await name.fill('');
        await name.fill('Evening usher');
        await other.getByRole('button', { name: 'Add role' }).press('Enter');
        await expect(other.getByText('Evening usher', { exact: true })).toBeVisible();
        await name.fill('Later draft');
      },
    });
    await expect(page.getByText('Evening usher', { exact: true })).toBeVisible();
    write.release();
    await write.delivered;
    await expect(page.getByRole('button', { name: 'Add role' })).toBeEnabled();
    await expect(page.getByText('Evening usher', { exact: true })).toBeVisible();
    await expect(page.getByText('Room host', { exact: true })).toHaveCount(1);
    await page.reload();
    await expect(page.getByLabel('Role name')).toHaveValue('Later draft');
  } finally {
    write.release();
  }
});

test('a committed role with a lost acknowledgement can be retried once the same owner returns @phone', async ({
  page,
}) => {
  const { visit, at } = await workshop(page);
  const url = `${at}/events/crew-workshop/crew`;
  await visit('nora');
  await page.getByLabel('Role name').fill('Evening host');
  const write = await holdMemberResponse(page, url, 'PUT', { status: 503 });
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await write.held;
  const covered = () => expect(page.getByLabel('Role name')).toHaveCount(0);
  await returnToMemberTab(page, {
    url,
    covered,
    whileHeld: async () => {
      write.release();
      await write.delivered;
      await covered();
    },
  });
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByLabel('Role name')).toHaveValue('Evening host');
  await expect(page.getByText('Evening host', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(page.getByLabel('Role name')).toBeFocused();
  await expect(page.getByLabel('Role name')).toHaveValue('');
  await expect(page.getByText('Evening host', { exact: true })).toHaveCount(1);
});

test('checklist completion arriving after an older read shows the committed tasks @phone', async ({
  page,
}) => {
  const { visit, at } = await workshop(page);
  const url = `${at}/events/crew-workshop/crew`;
  await visit('nora');
  const write = await holdMemberResponse(page, url, 'PUT', { beforeCommit: true });
  await page.getByRole('button', { name: 'Create checklist tasks' }).press('Enter');
  await write.held;
  const covered = () => expect(page.getByRole('link', { name: 'Prepare the room' })).toHaveCount(0);
  await returnToMemberTab(page, {
    url,
    covered,
    whileHeld: async () => {
      write.release();
      await write.delivered;
      await covered();
    },
  });
  await expect(page.getByRole('link', { name: 'Prepare the room' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Welcome attendees' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create checklist tasks' })).toHaveCount(0);
});

test('a temporary member check failure keeps a refused role draft for the returning owner @phone', async ({
  page,
}) => {
  const { visit, at } = await workshop(page);
  const url = `${at}/events/crew-workshop/crew`;
  await visit('nora');
  const name = page.getByLabel('Role name');
  await name.fill('Closing host');
  const write = await holdMemberResponse(page, url, 'PUT', { refuseBeforeCommit: 503 });
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await write.held;
  try {
    await returnToMemberTab(page, {
      url,
      verificationStatus: 503,
      covered: () => expect(name).toHaveCount(0),
      whileHeld: async () => {
        write.release();
        await write.delivered;
      },
    });
    await expect(page.getByText('The event crew could not be loaded.')).toBeVisible();
    await expect(name).toHaveCount(0);
    const retry = page.getByRole('button', { name: 'Try again' });
    await retry.press('Enter');
    await expect(name).toHaveValue('Closing host');
    await expect(page.getByRole('alert')).toBeFocused();
    await expect(page.getByText('Closing host', { exact: true })).toHaveCount(0);
    await retry.press('Enter');
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('');
    await expect(page.getByText('Closing host', { exact: true })).toHaveCount(1);
  } finally {
    write.release();
  }
});

test('a refused private budget save leaves the verified total unchanged until the owner retries @phone', async ({
  page,
}) => {
  const { visit, at } = await workshop(page);
  const url = `${at}/events/crew-workshop/crew`;
  await visit('nora');
  const item = page.getByLabel('Budget item');
  await item.fill('Room deposit');
  await page.getByLabel('Planned (DKK)').fill('10');
  await page.getByLabel('Spent (DKK)').fill('8.25');
  const write = await holdMemberResponse(page, url, 'PUT', { refuseBeforeCommit: 503 });
  await page.getByRole('button', { name: 'Add budget line' }).press('Enter');
  await write.held;
  try {
    await returnToMemberTab(page, {
      url,
      covered: () => expect(item).toHaveCount(0),
      whileHeld: async () => {
        write.release();
        await write.delivered;
      },
    });
    await expect(page.getByRole('alert')).toBeFocused();
    await expect(item).toHaveValue('Room deposit');
    await expect(page.getByLabel('Spent (DKK)')).toHaveValue('8.25');
    await expect(page.getByText('Room deposit', { exact: true })).toHaveCount(0);
    await expect(page.getByText('DKK 0.00 spent', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(item).toBeFocused();
    await expect(item).toHaveValue('');
    await expect(page.getByText('Room deposit', { exact: true })).toHaveCount(1);
    await expect(page.getByText('DKK 8.25 spent', { exact: true })).toBeVisible();
  } finally {
    write.release();
  }
});
