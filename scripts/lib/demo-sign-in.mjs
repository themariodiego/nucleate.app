import { readSettings } from './local-settings.mjs';

/**
 * Signs a browser context in as a demo person, such as `alpha.lead`, without a password: the app's
 * demo door starts a session for whoever holds the seed token. The door exists in local and preview
 * builds only, and the context needs the app's address as its `baseURL`.
 * @param {import('@playwright/test').BrowserContext} context
 * @param {string} person
 */
export async function signInAs(context, person) {
  const headers = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
  const answer = await context.request.post(`/api/demo/session/${person}`, { headers });
  if (answer.ok()) return;
  throw new Error(
    `The app did not sign ${person} in (status ${answer.status()}). ` +
      'Run `pnpm app:setup`, and `pnpm seed` if the demo data is gone.',
  );
}
