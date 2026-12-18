import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appAnswers } from './dev-server.mjs';
import { account, preview, previewDirectory, production } from './published.mjs';

const web = new URL('../../apps/web/', import.meta.url);
/** Where a build of the app is written: the web app's files in `client`, the Worker in `nucleate_app`. */
export const buildFolder = new URL('dist/', web);

/**
 * The web app of a checkout: this one's, or that of another whose folder is given, such as a clone
 * that a test made and built with the clone's own command.
 * @param {string} [checkout]
 */
const webOf = (checkout) => (checkout ? pathToFileURL(join(checkout, 'apps/web/')) : web);

/**
 * What a build is told by the process that starts it. The Cloudflare environment it is for is the
 * one asked for here, whatever the shell names. And a build is never told the Cloudflare token: a
 * build runs the code of every package it is made with, and none of them deploys anything.
 * @param {NodeJS.ProcessEnv} surroundings @param {string} [cloudflareEnv]
 * @returns {NodeJS.ProcessEnv}
 */
export function surroundingsOfABuild(surroundings, cloudflareEnv) {
  /** @type {NodeJS.ProcessEnv} */
  const told = { ...surroundings, CLOUDFLARE_ENV: cloudflareEnv };
  if (!cloudflareEnv) delete told.CLOUDFLARE_ENV;
  delete told.CLOUDFLARE_API_TOKEN;
  return told;
}

/**
 * Builds the web app and the Worker, in place of whatever build was there: nothing of an earlier
 * build, for another environment, is left beside the new one.
 * @param {string} [cloudflareEnv] the Cloudflare environment to build for. None is a build for no named environment.
 */
export function build(cloudflareEnv) {
  rmSync(buildFolder, { recursive: true, force: true });
  const built = spawnSync('pnpm', ['exec', 'vite', 'build'], {
    cwd: fileURLToPath(web),
    env: surroundingsOfABuild(process.env, cloudflareEnv),
    encoding: 'utf8',
  });
  if (built.status !== 0) throw new Error(`The build failed.\n${built.stdout}${built.stderr}`);
}

/** @returns {Promise<number>} a port of this machine that nothing is listening on */
const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
      probe.close(() => {
        resolve(port);
      });
    });
  });

/**
 * Serves the build that is there on an address of this machine, as Cloudflare would serve it: the
 * Worker, the pages and the pages' headers. `stop` ends it.
 * @param {string} [cloudflareEnv] the Cloudflare environment the build was made for
 * @param {string} [checkout] the folder of another checkout, to serve the build that is there
 */
export async function serveBuild(cloudflareEnv, checkout) {
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const env = { ...process.env, ...(cloudflareEnv && { CLOUDFLARE_ENV: cloudflareEnv }) };
  const child = spawn('pnpm', ['exec', 'vite', 'preview', '--port', String(port), '--strictPort'], {
    cwd: fileURLToPath(webOf(checkout)),
    env,
    detached: true, // its own process group, so that stop reaches the Workers runtime too
    stdio: 'ignore',
  });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const stop = async () => {
    if (child.pid && child.exitCode === null) process.kill(-child.pid);
    await exited;
  };
  const deadline = Date.now() + 60_000;
  while (!(await appAnswers(origin))) {
    if (child.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`The build did not come up at ${origin}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { origin, stop };
}

/**
 * What a build says about itself: the Worker's configuration as the build wrote it down.
 * @returns {BuiltConfig}
 */
export function builtConfig() {
  /** @type {unknown} */
  const config = JSON.parse(
    readFileSync(new URL('nucleate_app/wrangler.json', buildFolder), 'utf8'),
  );
  return /** @type {BuiltConfig} */ (config);
}

/**
 * Every file of a build, named from the build's folder on, with what is in it.
 * @param {string} [checkout] the folder of another checkout, to read the build that is there
 */
export function builtFiles(checkout) {
  const root = fileURLToPath(new URL('dist/', webOf(checkout)));
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((file) => ({ name: relative(root, file), contents: readFileSync(file, 'utf8') }));
}

/**
 * @typedef {object} BuiltConfig the parts of a built Worker's configuration that say where it would go and what it could reach
 * @property {string} [name]
 * @property {string} [account_id]
 * @property {string} [targetEnvironment] the Cloudflare environment the build was made for
 * @property {string} [main]
 * @property {boolean} [no_bundle]
 * @property {({ type?: string, globs?: string[] } & Record<string, unknown>)[]} [rules]
 * @property {{ directory?: string, not_found_handling?: string, run_worker_first?: string[] } & Record<string, unknown>} [assets]
 * @property {Record<string, unknown>} [vars]
 * @property {({ pattern: string, custom_domain?: boolean } & Record<string, unknown>)[]} [routes]
 * @property {boolean} [workers_dev]
 * @property {boolean} [preview_urls] whether each version is served at an address of its own
 * @property {{ binding?: string, database_name?: string, database_id?: string, migrations_dir?: string }[]} [d1_databases]
 * @property {{ bindings?: Record<string, unknown>[] }} [durable_objects]
 * @property {Record<string, Record<string, unknown>>} [exports] the classes the Worker exports, and what becomes of each one's storage
 * @property {{ required?: string[] }} [secrets]
 */

/**
 * Everything a build for the preview is known to say about itself. The first lines are what the
 * refusal below reads, one by one. The rest is what Wrangler writes into every build and what
 * binds nothing: how the Worker is built, served and named.
 */
const known = new Set([
  ...['name', 'account_id', 'targetEnvironment', 'vars', 'routes', 'workers_dev', 'preview_urls'],
  ...['d1_databases', 'durable_objects', 'exports'],
  ...['configPath', 'userConfigPath', 'topLevelName', 'definedEnvironments', 'send_metrics'],
  ...['compatibility_date', 'jsx_factory', 'jsx_fragment', 'rules', 'main', 'no_bundle'],
  ...['assets', 'secrets', 'upload_source_maps', 'python_modules', 'dev'],
]);

/**
 * The one thing a build for the preview exports: the chapter store, with storage of its own. In
 * Wrangler's schema an entry of `exports` can also hand a store's storage to another Worker of the
 * account or take another's over (`transferred_to`, `transfer_from`), and delete or rename one.
 */
const chapterStoreAlone = { ChapterStore: { type: 'durable-object', storage: 'sqlite' } };

/** Whether a value of a configuration holds nothing: no value, or lists and groups of nothing. */
const holdsNothing = (/** @type {unknown} */ value) =>
  value === undefined ||
  value === null ||
  (typeof value === 'object' && Object.values(value).every(holdsNothing));

/**
 * Why a build must not be deployed to the preview, or `undefined` if it may. Wrangler refuses a
 * build made for another environment, but not one made for none: it would send that one wherever
 * its top level says. So the deploy command asks here first. Everything a preview build names must
 * be the preview's own: its environment, its one address and no other for a version, its one
 * database by its id, and chapter stores of its own Worker, exported as they are and nothing else
 * with them. And it may say nothing that a build for the preview is not known to
 * say: a binding of a kind that is not looked at here, a bucket or a queue or another Worker,
 * could reach what is not the preview's.
 * @param {BuiltConfig} config
 */
export function refusalToDeployToPreview(config) {
  const { name, targetEnvironment, vars = {}, routes = [], d1_databases: databases = [] } = config;
  const addresses = routes.map(({ pattern }) => pattern);
  const [host] = [new URL(preview).host];
  if (targetEnvironment !== 'preview')
    return `it was built for ${targetEnvironment ? `the environment "${targetEnvironment}"` : 'no named environment'}, not for the preview`;
  if (vars.ENVIRONMENT !== 'preview')
    return `it says its environment is ${JSON.stringify(vars.ENVIRONMENT)}, not "preview"`;
  // A deploy hands the code over from the preview's own settings (scripts/lib/demo-code.mjs).
  if ('DEMO_CODE' in vars)
    return 'it names the demo door’s code, DEMO_CODE, which must be in no file: only the Cloudflare dashboard shows it';
  if (name !== 'nucleate-app-preview') return `its Worker is named "${name}"`;
  if (config.account_id !== account) return `it names the account "${config.account_id}"`;
  if (addresses.length !== 1 || addresses[0] !== host || config.workers_dev !== false)
    return `it would answer at ${addresses.join(', ') || 'no address of its own'}${config.workers_dev === false ? '' : ' and at a workers.dev address'}, not at ${host} alone`;
  // Left out, Wrangler keeps whatever the Worker has: only `false` says there is no such address.
  if (config.preview_urls !== false)
    return `it does not switch off an address for each version (preview_urls is ${JSON.stringify(config.preview_urls)}, not false): it must answer at ${host} alone`;
  const [directory] = databases;
  if (databases.length !== 1 || !directory)
    return `it binds ${databases.length} databases, not the preview’s one directory`;
  if (directory.binding !== 'DIRECTORY' || directory.database_name !== previewDirectory.name)
    return `its database "${directory.database_name}" is not the preview’s own`;
  if (directory.database_id !== previewDirectory.id)
    return `its database "${directory.database_name}" has the id "${directory.database_id}", which is not the preview’s own`;
  // A chapter store that named another Worker (`script_name`) would be that Worker's storage.
  const stores = JSON.stringify(config.durable_objects?.bindings ?? []);
  if (stores !== JSON.stringify([{ name: 'CHAPTER', class_name: 'ChapterStore' }]))
    return `its chapter stores are not the preview’s own: ${stores}`;
  const exported = JSON.stringify(config.exports ?? {});
  if (exported !== JSON.stringify(chapterStoreAlone))
    return `its exports are not the preview’s one chapter store: ${exported}`;
  const [unknown] = Object.entries(config)
    .filter(([key, value]) => !known.has(key) && !holdsNothing(value))
    .map(([key]) => key);
  if (unknown)
    return `it has "${unknown}", which a build for the preview is not known to have. A binding of a kind this command does not know could reach what is not the preview’s. If the preview needs it, name it in scripts/lib/builds.mjs`;
  return undefined;
}

/**
 * Why a build must not be deployed to production, or `undefined` if it matches production's
 * required shape (`dk.nucleate.app`, Resend config, required production secrets without
 * `SEED_TOKEN`, separate directory DB from preview, single `ChapterStore` DO, no unknown bindings).
 * @param {BuiltConfig} config
 */
export function refusalToDeployToProduction(config) {
  const { name, targetEnvironment, vars = {}, routes = [], d1_databases: databases = [] } = config;
  const addresses = routes.map(({ pattern }) => pattern);
  const host = new URL(production).host;
  if (targetEnvironment !== 'production')
    return `it was built for ${targetEnvironment ? `the environment "${targetEnvironment}"` : 'no named environment'}, not for production`;
  if (vars.ENVIRONMENT !== 'production')
    return `it says its environment is ${JSON.stringify(vars.ENVIRONMENT)}, not "production"`;
  if ('DEMO_CODE' in vars) return 'it names DEMO_CODE, which belongs to the preview alone';
  if (vars.APP_ORIGIN !== production)
    return `its APP_ORIGIN is ${JSON.stringify(vars.APP_ORIGIN)}, not ${JSON.stringify(production)}`;
  if (vars.EMAIL_PROVIDER !== 'resend')
    return `its EMAIL_PROVIDER is ${JSON.stringify(vars.EMAIL_PROVIDER)}, not "resend"`;
  if (typeof vars.RESEND_FROM !== 'string' || vars.RESEND_FROM.trim().length === 0)
    return 'it does not set a non-empty RESEND_FROM sender address';
  if (name !== 'nucleate-app-production') return `its Worker is named "${name}"`;
  if (addresses.length !== 1 || addresses[0] !== host || config.workers_dev !== false)
    return `it would answer at ${addresses.join(', ') || 'no address of its own'}${config.workers_dev === false ? '' : ' and at a workers.dev address'}, not at ${host} alone`;
  if (config.preview_urls !== false)
    return `it does not switch off preview_urls (got ${JSON.stringify(config.preview_urls)})`;
  const requiredSecrets = config.secrets?.required ?? [];
  for (const needed of ['OPERATOR_TOKEN', 'SESSION_SECRET', 'RESEND_API_KEY']) {
    if (!requiredSecrets.includes(needed)) return `its required secrets omit ${needed}`;
  }
  if (requiredSecrets.includes('SEED_TOKEN'))
    return 'its required secrets include SEED_TOKEN, which must never be in production';
  const [directory] = databases;
  if (databases.length !== 1 || !directory)
    return `it binds ${databases.length} databases, not production’s one directory`;
  if (
    directory.binding !== 'DIRECTORY' ||
    directory.database_name !== 'nucleate-directory-production'
  )
    return `its database "${directory.database_name}" is not production’s own`;
  if (!directory.database_id || directory.database_id === previewDirectory.id)
    return 'its database_id is missing or matches the preview directory’s id';
  const stores = JSON.stringify(config.durable_objects?.bindings ?? []);
  if (stores !== JSON.stringify([{ name: 'CHAPTER', class_name: 'ChapterStore' }]))
    return `its chapter stores are not production’s own: ${stores}`;
  const exported = JSON.stringify(config.exports ?? {});
  if (exported !== JSON.stringify(chapterStoreAlone))
    return `its exports are not production’s one chapter store: ${exported}`;
  const [unknown] = Object.entries(config)
    .filter(([key, value]) => !known.has(key) && !holdsNothing(value))
    .map(([key]) => key);
  if (unknown) return `it has "${unknown}", which a build for production is not known to have`;
  return undefined;
}
