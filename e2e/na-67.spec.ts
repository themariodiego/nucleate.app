import { randomUUID } from 'node:crypto';
import { teamsSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, caption, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith, names } from './support/gamma';
import { misfits } from './support/measure';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Story 10.4, "Track partners and sponsors": leads and members of the Partnerships team manage
// organisations, contacts (with provenance and complete deletion), pipeline stages, and spreadsheet
// imports with preview. Members outside the Partnerships team cannot open Partners.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const petraName = 'Petra Example';

/** Gamma with Greta (lead), Carl (coordinator, off Partnerships), Nora (member, off Partnerships) and Petra (member on Partnerships). */
async function partnersChapter(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const ids = await gamma.joined(petraName);
  const petraId = ids[petraName] ?? '';
  const created = await gamma.send('POST', `${gamma.at}/teams`, {
    name: 'Partnerships',
    purpose: 'Finds sponsors and partners, and keeps them close.',
  });
  const teams = teamsSchema.parse(await created.json()).teams;
  const partnerships = teams.find((team) => team.name === 'Partnerships');
  if (!partnerships) throw new Error('Expected Partnerships team');
  await gamma.send('POST', `${gamma.at}/teams/${partnerships.id}/members`, {
    members: [petraId],
  });
  return { gamma, petraId };
}

const test = base.extend<{
  chapter: Awaited<ReturnType<typeof partnersChapter>>;
}>({
  chapter: [async ({ page }, use) => use(await partnersChapter(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const field = (scope: Page | Locator, name: string) => scope.getByLabel(name, { exact: true });
const partnerList = (page: Page) => page.getByRole('list', { name: 'Partners', exact: true });
const partnerRow = (page: Page, org: string) =>
  partnerList(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: org, exact: true }) });

async function openPartners(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/partners`);
  await expect(title(page, 'Partners')).toBeVisible();
}

test('AC1: I can add an organisation with its contacts, what we are asking for and an owner @phone', async ({
  page,
  chapter: { gamma },
}) => {
  await test.step('Petra, on the Partnerships team, opens Partners from More', async () => {
    await gamma.signInAs(petraName);
    await page.goto(`/${gamma.slug}/home`);
    await expect(title(page, 'Home')).toBeVisible();
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const more = page.getByRole('dialog', { name: 'More', exact: true });
    const link = more.getByRole('link', { name: 'Partners', exact: true });
    await expect(link).toBeVisible();
    await link.click();
    await expect(title(page, 'Partners')).toBeVisible();
    await expect(
      closeUp(page.getByText('No partner organisations yet. Add one or import a spreadsheet.')),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('She adds an organisation with its contact, ask and owner', async () => {
    await button(page, 'Add organisation').click();
    const sheet = page.getByRole('dialog', { name: 'Add organisation', exact: true });
    await expect(field(sheet, 'Organisation')).toBeFocused();
    await field(sheet, 'Organisation').fill('Nordic BioLabs Example');
    await field(sheet, 'What we are asking for').fill('Venue sponsor for the winter symposium');
    await field(sheet, 'Owner').selectOption({ label: names.greta });
    await field(sheet, 'Contact name').fill('Soren Example');
    await field(sheet, 'Role').fill('Head of Partnerships');
    await field(sheet, 'Business email').fill('soren@example.org');
    await field(sheet, 'Where we got their details').fill('Met at Copenhagen Bio Summit');
    await field(sheet, 'Where we got their details').scrollIntoViewIfNeeded();
    await expect(closeUp(field(sheet, 'Where we got their details'))).toHaveValue(
      'Met at Copenhagen Bio Summit',
    );
  });

  await test.step('Saving shows “Organisation added.”', async () => {
    await stopClock(page);
    await button(page.getByRole('dialog'), 'Save organisation').click();
    await expect(closeUp(page.getByText('Organisation added.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The organisation appears with its ask, owner and contact count', async () => {
    const row = partnerRow(page, 'Nordic BioLabs Example');
    const ask = row.getByText('Venue sponsor for the winter symposium', { exact: true });
    await row.scrollIntoViewIfNeeded();
    await expect(closeUp(ask)).toBeVisible();
    await expect(row).toContainText(names.greta);
    await expect(row).toContainText('1 contact');
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: I can move it through the stages Lead, Contacted, In conversation, Proposal, Committed and Lost @phone', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Scandi Diagnostics Example',
    ask: 'Annual chapter grant',
    ownerId: petraId,
    stage: 'lead',
    contacts: [
      {
        name: 'Freja Example',
        role: 'Community Lead',
        email: 'freja@example.org',
        source: 'Warm intro from advisor',
      },
    ],
  });
  const { partner } = (await created.json()) as { partner: { id: string } };

  await openPartners(page, gamma);
  const stages = ['Contacted', 'In conversation', 'Proposal', 'Committed', 'Lost', 'Lead'] as const;

  await test.step('The organisation starts in Lead', async () => {
    const row = partnerRow(page, 'Scandi Diagnostics Example');
    const select = row.getByLabel('Stage for Scandi Diagnostics Example', { exact: true });
    await select.scrollIntoViewIfNeeded();
    await expect(closeUp(select)).toHaveValue('lead');
  });

  await test.step('Moving through every stage saves each step', async () => {
    const row = partnerRow(page, 'Scandi Diagnostics Example');
    const select = row.getByLabel('Stage for Scandi Diagnostics Example', { exact: true });
    for (const label of ['Contacted', 'In conversation', 'Proposal', 'Committed'] as const) {
      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/c/${gamma.slug}/partners/${partner.id}`) &&
          response.request().method() === 'PATCH' &&
          response.status() === 200,
      );
      await select.selectOption({ label });
      await saved;
    }
    await select.scrollIntoViewIfNeeded();
    await expect(closeUp(select)).toHaveValue('committed');
  });

  await test.step('Opening the organisation detail moves it to Lost and confirms the save', async () => {
    await partnerRow(page, 'Scandi Diagnostics Example')
      .getByRole('link', { name: 'Scandi Diagnostics Example', exact: true })
      .click();
    await expect(title(page, 'Scandi Diagnostics Example')).toBeVisible();
    const detailStage = field(page, 'Stage');
    await expect(detailStage).toHaveValue('committed');
    await stopClock(page);
    await detailStage.selectOption({ label: 'Lost' });
    await expect(closeUp(page.getByText('Stage updated.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The Lost stage persists after reload and all six stages are available', async () => {
    await page.reload();
    await expect(title(page, 'Scandi Diagnostics Example')).toBeVisible();
    const afterReload = field(page, 'Stage');
    await afterReload.scrollIntoViewIfNeeded();
    await expect(closeUp(afterReload)).toHaveValue('lost');
    // Confirm all 6 stage labels exist as options.
    for (const label of stages) {
      await expect(afterReload.getByRole('option', { name: label, exact: true })).toHaveCount(1);
    }
    expect(partner.id).toBeTruthy();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: I can import organisations and contacts from a spreadsheet file and see a preview before anything is saved @phone', async ({
  page,
  chapter: { gamma },
}) => {
  const csv = [
    'Organisation,Ask,Stage,Contact name,Role,Email,Source',
    'Fjord Therapeutics Example,Keynote speaker and venue,Lead,Mikkel Example,VP Research,mikkel@example.org,Met at Nordic Life Science Days',
    'Fjord Therapeutics Example,Keynote speaker and venue,Lead,Linnea Example,Events Manager,linnea@example.org,Company website',
    'Baltic MedTech Example,Lab tour for fellows,Contacted,Kasper Example,Director,kasper@example.org,',
  ].join('\n');

  await gamma.signInAs(petraName);
  await openPartners(page, gamma);

  let importRequests = 0;
  await page.route(`**/api/c/${gamma.slug}/partners/import`, async (route) => {
    importRequests++;
    await route.continue();
  });

  await test.step('Petra selects a CSV file and sees a preview before anything is saved', async () => {
    await button(page, 'Import spreadsheet').click();
    const sheet = page.getByRole('dialog', { name: 'Import spreadsheet', exact: true });
    await sheet.getByLabel('Spreadsheet file', { exact: true }).setInputFiles({
      name: 'sponsors-list.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    const summary = sheet.getByText('Ready to import: 2 organisations, 3 contacts.');
    await summary.scrollIntoViewIfNeeded();
    await expect(closeUp(summary)).toBeVisible();
    await expect(sheet).toContainText('Fjord Therapeutics Example');
    await expect(sheet).toContainText('Mikkel Example');
    await expect(sheet).toContainText('Baltic MedTech Example');
    // Verify nothing was saved to the server yet.
    expect(importRequests).toBe(0);
    const beforeImport = await gamma.send('GET', `${gamma.at}/partners`);
    const beforeJson = (await beforeImport.json()) as { partners: unknown[] };
    expect(beforeJson.partners).toHaveLength(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Confirming Import saves the organisations and contacts', async () => {
    await stopClock(page);
    await button(page.getByRole('dialog'), 'Import organisations').click();
    await expect(closeUp(page.getByText('Partners imported.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Fjord Therapeutics Example appears with its two contacts', async () => {
    expect(importRequests).toBe(1);
    const fjord = partnerRow(page, 'Fjord Therapeutics Example');
    await fjord.scrollIntoViewIfNeeded();
    await expect(closeUp(fjord.getByText('2 contacts', { exact: true }))).toBeVisible();
  });

  await test.step('Baltic MedTech Example appears with its contact', async () => {
    const baltic = partnerRow(page, 'Baltic MedTech Example');
    await baltic.scrollIntoViewIfNeeded();
    await expect(closeUp(baltic.getByText('1 contact', { exact: true }))).toBeVisible();
  });
});

test('AC4: Each contact shows where we got their details, and I can delete a contact completely @phone', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Nordic Genomics Example',
    ask: 'Mentorship and workshop sponsorship',
    ownerId: petraId,
    stage: 'in_conversation',
    contacts: [
      {
        name: 'Ida Example',
        role: 'Scientific Director',
        email: 'ida@example.org',
        source: 'Met at Copenhagen Biotech Mixer',
      },
      {
        name: 'Oskar Example',
        role: 'Community Partner',
        email: 'oskar@example.org',
        source: 'Referred by chapter alumni',
      },
    ],
  });
  const { partner } = (await created.json()) as { partner: { id: string } };

  await gamma.signInAs(petraName);
  await page.goto(`/${gamma.slug}/partners/${partner.id}`);
  await expect(title(page, 'Nordic Genomics Example')).toBeVisible();

  await test.step('Each contact visibly shows where we got their details', async () => {
    const sourceLine = page.getByText('Source: Met at Copenhagen Biotech Mixer', { exact: true });
    await sourceLine.scrollIntoViewIfNeeded();
    await expect(closeUp(sourceLine)).toBeVisible();
    await expect(
      page.getByText('Source: Referred by chapter alumni', { exact: true }),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Deleting a contact asks for confirmation and removes it completely', async () => {
    await button(page, 'Delete Ida Example').click();
    const askSheet = page.getByRole('dialog', { name: 'Delete Ida Example?', exact: true });
    await expect(askSheet).toBeVisible();
    await stopClock(page);
    await button(askSheet, 'Delete contact').click();
    await expect(closeUp(page.getByText('Contact deleted.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The deleted contact is gone from the screen and the server, and focus stays on a control', async () => {
    await expect(page.getByText('Ida Example')).toHaveCount(0);
    await expect(page.getByText('ida@example.org')).toHaveCount(0);
    // Focus hands off cleanly to the remaining contact's delete button (never document.body).
    await expect(button(page, 'Delete Oskar Example')).toBeFocused();

    await page.reload();
    await expect(title(page, 'Nordic Genomics Example')).toBeVisible();
    await expect(page.getByText('Ida Example')).toHaveCount(0);
    const remaining = page.getByText('Source: Referred by chapter alumni', { exact: true });
    await remaining.scrollIntoViewIfNeeded();
    await expect(closeUp(remaining)).toBeVisible();
    const detail = await gamma.send('GET', `${gamma.at}/partners/${partner.id}`);
    const body = (await detail.json()) as { partner: { contacts: { name: string }[] } };
    expect(body.partner.contacts.map((c) => c.name)).toEqual(['Oskar Example']);
  });
});

test('AC5: Members outside the partnerships team cannot open Partners @phone', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Secret Sponsor Example',
    ask: 'Private seed sponsorship',
    ownerId: petraId,
    stage: 'proposal',
    contacts: [
      {
        name: 'Henrik Example',
        role: 'Partner',
        email: 'henrik@example.org',
        source: 'Board intro',
      },
    ],
  });
  const { partner } = (await created.json()) as { partner: { id: string } };

  await test.step('Nora, outside Partnerships, does not see Partners in More', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/home`);
    await expect(title(page, 'Home')).toBeVisible();
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const more = page.getByRole('dialog', { name: 'More', exact: true });
    await expect(more.getByRole('link', { name: 'Teams', exact: true })).toBeVisible();
    await expect(more.getByRole('link', { name: 'Partners', exact: true })).toHaveCount(0);
  });

  await test.step('Navigating directly to Partners shows a clear refusal and hides all partner data', async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'More', exact: true })).toBeHidden();
    await page.goto(`/${gamma.slug}/partners`);
    await expect(title(page, 'Partners is for the partnerships team')).toBeVisible();
    const refusedSays = page.getByText(
      'Only chapter leads and members of the Partnerships team can open Partners.',
      { exact: true },
    );
    await refusedSays.scrollIntoViewIfNeeded();
    await expect(closeUp(refusedSays)).toBeVisible();
    await expect(page.getByText('Secret Sponsor Example')).toHaveCount(0);
    await expect(page.getByText('Henrik Example')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
    await caption(
      page,
      'Navigating directly to Partners shows a clear refusal and hides all partner data',
      'bottom',
    );
  });

  await test.step('Direct detail URL and API routes return 404 for members and non-partnerships coordinators', async () => {
    await page.goto(`/${gamma.slug}/partners/${partner.id}`);
    await expect(title(page, 'Partners is for the partnerships team')).toBeVisible();
    await expect(page.getByText('Secret Sponsor Example')).toHaveCount(0);
    expect((await page.request.get(`${gamma.at}/partners`)).status()).toBe(404);
    expect((await page.request.get(`${gamma.at}/partners/${partner.id}`)).status()).toBe(404);

    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/partners`);
    await expect(title(page, 'Partners is for the partnerships team')).toBeVisible();
    const carlRefusedSays = page.getByText(
      'Only chapter leads and members of the Partnerships team can open Partners.',
      { exact: true },
    );
    await carlRefusedSays.scrollIntoViewIfNeeded();
    await expect(closeUp(carlRefusedSays)).toBeVisible();
    expect((await page.request.get(`${gamma.at}/partners`)).status()).toBe(404);
    await caption(
      page,
      'Direct detail URL and API routes return 404 for members and non-partnerships coordinators',
      'bottom',
    );
  });
});

test('rolls back failed stage updates and fits 320px, 390px and 1440px screens', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Aurora Bio Example',
    ask: 'Host a pitch night',
    ownerId: petraId,
    stage: 'lead',
    contacts: [
      {
        name: 'Maja Example',
        role: 'Scout',
        email: 'maja@example.org',
        source: 'Direct outreach',
      },
    ],
  });
  const { partner } = (await created.json()) as { partner: { id: string } };

  await gamma.signInAs(petraName);
  await openPartners(page, gamma);

  const held = await holdMemberResponse(
    page,
    `**/api/c/${gamma.slug}/partners/${partner.id}`,
    'PATCH',
    { refuseBeforeCommit: 503 },
  );
  const stageSelect = partnerRow(page, 'Aurora Bio Example').getByLabel(
    'Stage for Aurora Bio Example',
    { exact: true },
  );
  await stageSelect.selectOption('proposal');
  await expect(stageSelect).toHaveValue('proposal');
  await held.held;
  await held.remove();
  await expect(stageSelect).toHaveValue('lead');
  await expect(page.getByText('Could not save. Try again.', { exact: true })).toBeVisible();

  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    expect(await misfits(page), `list overflow at ${size.width}px`).toEqual([]);
  }
  await page.goto(`/${gamma.slug}/partners/${partner.id}`);
  await expect(title(page, 'Aurora Bio Example')).toBeVisible();
  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    expect(await misfits(page), `detail overflow at ${size.width}px`).toEqual([]);
  }
  await page.setViewportSize(desktop);
});

test('keeps partner contacts hidden while the tab is covered or awaiting verification', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Polaris Bio Example',
    ask: 'Host a lab tour',
    ownerId: petraId,
    stage: 'contacted',
    contacts: [
      {
        name: 'Maja Example',
        role: 'Scout',
        email: 'maja@example.org',
        source: 'Direct outreach',
      },
    ],
  });
  const { partner } = (await created.json()) as { partner: { id: string } };

  await gamma.signInAs(petraName);
  await page.goto(`/${gamma.slug}/partners/${partner.id}`);
  await expect(title(page, 'Polaris Bio Example')).toBeVisible();
  await expect(page.getByText('Maja Example')).toBeVisible();

  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/partners/${partner.id}`,
    covered: async () => {
      await expect(page.getByText('Maja Example')).toHaveCount(0);
      await expect(page.getByText('maja@example.org')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(page.getByText('Maja Example')).toBeVisible();
    },
  });
});
