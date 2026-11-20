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
  throw new NotSignedIn(person, answer.status());
}

/** Why the demo door stayed shut, said so that the person at the keyboard knows what to do. */
export class NotSignedIn extends Error {
  /** @param {string} person @param {number} status */
  constructor(person, status) {
    /** @type {Record<number, string>} */
    const why = {
      404:
        `Nobody called ${person} is in the demo data. Its people are alpha.lead, ` +
        'alpha.coordinator, alpha.member1, alpha.member2 and alpha.member3, and the same five ' +
        'in beta. If that is who you asked for, run `pnpm seed`: the demo data is gone.',
      401: 'Run `pnpm app:setup`: the seed token of this machine is not the one the app has.',
    };
    super(
      `The app did not sign ${person} in (status ${status}). ` +
        (why[status] ?? 'What `pnpm dev` printed says why.'),
    );
  }
}
