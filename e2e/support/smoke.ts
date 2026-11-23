import { expect, type Page } from '@playwright/test';
import { test, type DemoPerson } from './evidence';

/**
 * The smoke test: the app is up, shows a signed-out visitor only the sign-in screen, and takes a
 * signed-in member home. It is `e2e/smoke.spec.ts`, which also runs on a phone-sized screen, and
 * the same walk is filmed as criterion 4 of story 1.3.
 */
export async function smoke({
  page,
  as,
}: {
  page: Page;
  as: (person: DemoPerson) => Promise<void>;
}) {
  const signIn = page.getByRole('heading', { name: 'Sign in to your chapter' });
  const home = page.getByRole('heading', { name: 'Home' });
  await test.step('Signed out, the app shows the sign-in screen', async () => {
    await page.goto('/');
    await expect(signIn).toBeVisible();
    // Written into the run's results: the window this test really ran in.
    const window = await page.evaluate(
      () => `${innerWidth} by ${innerHeight}${navigator.maxTouchPoints > 0 ? ', with touch' : ''}`,
    );
    test.info().annotations.push({ type: 'window', description: window });
  });

  // One line each, where the sign-in screen is shown: a caption of two lines would cut its logotype.
  await test.step('Signed out, /alpha/home shows only the sign-in screen', async () => {
    await page.goto('/alpha/home');
    await expect(signIn).toBeVisible();
    await expect(home).toBeHidden();
    await expect(page.getByText('Alpha')).toHaveCount(0);
    expect((await page.request.get('/api/c/alpha/me')).status()).toBe(401);
  });

  // One line here too: Home's card, taller since story 2.4, lifts its logotype into a second line.
  await test.step('Signed in as a demo member: the home screen', async () => {
    await as('alpha.member1');
    await page.goto('/');
    await expect(page).toHaveURL('/alpha/home');
    await expect(home).toBeVisible();
    await expect(
      page.getByText('You are signed in as Alma Example, a member of Alpha.'),
    ).toBeVisible();
    await expect(signIn).toBeHidden();
    const picture = test.info().outputPath('home.png');
    await page.screenshot({ path: picture });
    await test.info().attach('home', { path: picture });
  });

  await test.step('A press on Sign out, and the sign-in screen is back', async () => {
    // Behind More since story 2.7: the rail's on a computer, the bar's on a phone.
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(signIn).toBeVisible();
    await expect(home).toBeHidden();
    expect((await page.request.get('/api/c/alpha/me')).status()).toBe(401);
  });
}
