// pnpm chapter:create: starts a chapter's workspace and invites its first lead. It asks the local
// app, as `pnpm seed` does, with the operator's token of this machine, which opens nothing else.
import { parseArgs } from 'node:util';
import { homeCurrencyOf } from '../packages/shared/src/home-currency.ts';
import { appForTheMoment } from './lib/dev-server.mjs';
import { readSettings } from './lib/local-settings.mjs';

// The refusals are listed here and not read from the shared schema (`chapterRefusals` in
// packages/shared/src/chapter.ts): Node reads a TypeScript file only when its imports name their
// extensions, and that file takes zod from `./zod`. A refusal this list lacks is said as a status.
/** Why the app starts no chapter, for each refusal its route gives. @type {Record<string, (slug: string) => string>} */
const refusals = {
  name: () => 'A chapter’s name is 1 to 60 characters, on one line.',
  slug: () =>
    'A short name is 2 to 32 small letters, digits and hyphens. It starts with a letter, ' +
    'and no hyphen stands at its end or next to another.',
  reserved: (slug) => `The short name ${slug} is kept for the app itself. Choose another.`,
  country: () =>
    'A home country is said as its two-letter code, such as DK for Denmark or SE for Sweden. ' +
    'The chapter starts in that country’s currency.',
  lead: () => 'The lead’s email is not an email address.',
  demo: () =>
    'Alpha, Beta and their people are the demo data’s. Choose another short name, ' +
    'and a lead who is not a demo person.',
  taken: (slug) => `The short name ${slug} is already taken. Choose another.`,
};

/** @param {string} words @returns {never} */
function stop(words) {
  process.stderr.write(`${words}\n`);
  process.exit(1);
}

const text = /** @type {const} */ ({ type: 'string' });
const asked = (() => {
  try {
    return parseArgs({ options: { name: text, slug: text, country: text, lead: text } }).values;
  } catch {
    return {};
  }
})();
const { name, slug, lead } = asked;
// Sent as it was typed: whether it is a country is the route's to say.
const country = asked.country?.trim();
if (!name || !slug || !country || !lead) {
  stop(
    'Usage: pnpm chapter:create --name "<Chapter>" --slug <short-name> --country <two letters> ' +
      '--lead <email>',
  );
}
const token = readSettings().OPERATOR_TOKEN;
if (!token) stop('This machine has no operator’s token yet. Run `pnpm app:setup` first.');

const app = await appForTheMoment('no chapter was started');
try {
  const answer = await fetch(`${app.origin}/api/operator/chapters`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, slug, country, lead }),
  });
  /** @type {unknown} */
  const said = await answer.json().catch(() => undefined);
  const refused = typeof said === 'object' && said !== null && 'refused' in said && said.refused;
  if (answer.status === 201) {
    // The route took the country, so it is two plain letters: in capitals, the code it read.
    const home = country.toUpperCase();
    process.stdout.write(
      `Created the chapter ${name} at ${app.origin}/${slug}.\n` +
        `It starts in ${homeCurrencyOf(home)}, the currency of its home country (${home}). ` +
        'A lead can choose another in its settings.\n' +
        `Invited ${lead} to lead it. The invitation is the only way in, and works once, ` +
        'within 14 days.\n' +
        'No email leaves this machine: the invitation is in the local app’s outbox.\n' +
        `You are not a member of ${name}, and the operator’s token opens nothing of it.\n`,
    );
  } else {
    const why =
      refusals[String(refused)]?.(slug) ??
      `The app at ${app.origin} refused (status ${answer.status}). Run \`pnpm app:setup\`, ` +
        'and check that no other checkout is running on this address.';
    process.stderr.write(`No chapter was started. ${why}\n`);
    process.exitCode = 1;
  }
} finally {
  await app.stop();
}
