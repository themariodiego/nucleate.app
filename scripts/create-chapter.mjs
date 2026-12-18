// pnpm chapter:create: starts a chapter's workspace and invites its first lead.
// Without `--origin`, it asks the local app (as `pnpm seed` does) with the local machine's
// `OPERATOR_TOKEN` from `apps/worker/.dev.vars`. With `--origin https://<domain>`, it skips the
// local dev server, reads `process.env.OPERATOR_TOKEN`, and posts directly to the live deployment.
import { parseArgs } from 'node:util';
import { formatChapterCreated, parseRemoteOrigin } from './lib/create-chapter.mjs';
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
    return parseArgs({
      options: { name: text, slug: text, country: text, lead: text, origin: text },
    }).values;
  } catch {
    return {};
  }
})();
const { name, slug, lead, origin: rawOrigin } = asked;
// Sent as it was typed: whether it is a country is the route's to say.
const country = asked.country?.trim();
if (!name || !slug || !country || !lead) {
  stop(
    'Usage: pnpm chapter:create --name "<Chapter>" --slug <short-name> --country <two letters> ' +
      '--lead <email> [--origin <https://domain>]',
  );
}

const remote = rawOrigin !== undefined;
const remoteOrigin = remote ? parseRemoteOrigin(rawOrigin) : undefined;
if (remote && !remoteOrigin) {
  stop('The --origin address must start with https:// (or http://localhost).');
}

const token = remote ? process.env.OPERATOR_TOKEN?.trim() : readSettings().OPERATOR_TOKEN;
if (!token) {
  stop(
    remote
      ? 'Set the OPERATOR_TOKEN environment variable before creating a chapter against a remote deployment.'
      : 'This machine has no operator’s token yet. Run `pnpm app:setup` first.',
  );
}

const app = remoteOrigin
  ? { origin: remoteOrigin, stop: () => Promise.resolve() }
  : await appForTheMoment('no chapter was started');
try {
  const answer = await fetch(`${app.origin}/api/operator/chapters`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name, slug, country, lead }),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  /** @type {unknown} */
  const said = await answer.json().catch(() => undefined);
  const refused = typeof said === 'object' && said !== null && 'refused' in said && said.refused;
  if (answer.status === 201) {
    process.stdout.write(
      formatChapterCreated({ name, slug, country, lead, origin: app.origin, remote }),
    );
  } else {
    const fallback = remote
      ? `The app at ${app.origin} refused (status ${answer.status}). Check OPERATOR_TOKEN and the deployment’s production settings.`
      : `The app at ${app.origin} refused (status ${answer.status}). Run \`pnpm app:setup\`, ` +
        'and check that no other checkout is running on this address.';
    const why = refusals[String(refused)]?.(slug) ?? fallback;
    process.stderr.write(`No chapter was started. ${why}\n`);
    process.exitCode = 1;
  }
} finally {
  await app.stop();
}
