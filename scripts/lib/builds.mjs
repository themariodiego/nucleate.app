import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appAnswers } from './dev-server.mjs';
import { account, preview } from './published.mjs';

const web = new URL('../../apps/web/', import.meta.url);
/** Where a build of the app is written: the web app's files in `client`, the Worker in `nucleate_app`. */
export const buildFolder = new URL('dist/', web);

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
 */
export async function serveBuild(cloudflareEnv) {
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const env = { ...process.env, ...(cloudflareEnv && { CLOUDFLARE_ENV: cloudflareEnv }) };
  const child = spawn('pnpm', ['exec', 'vite', 'preview', '--port', String(port), '--strictPort'], {
    cwd: fileURLToPath(web),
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

/** Every file of a build, named from the build's folder on, with what is in it. */
export function builtFiles() {
  const root = fileURLToPath(buildFolder);
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((file) => ({ name: relative(root, file), contents: readFileSync(file, 'utf8') }));
}

/**
 * @typedef {object} BuiltConfig the parts of a built Worker's configuration that say where it would go
 * @property {string} [name]
 * @property {string} [account_id]
 * @property {string} [targetEnvironment] the Cloudflare environment the build was made for
 * @property {Record<string, unknown>} [vars]
 * @property {{ pattern: string }[]} [routes]
 * @property {boolean} [workers_dev]
 * @property {{ database_name: string }[]} [d1_databases]
 */

/**
 * Why a build must not be deployed to the preview, or `undefined` if it may. Wrangler refuses a
 * build made for another environment, but not one made for none: it would send that one wherever
 * its top level says. So `pnpm deploy:preview` asks here first. Everything a preview build names
 * must be the preview's own: its environment, its one address, and storage that carries its name.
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
  if (name !== 'nucleate-app-preview') return `its Worker is named "${name}"`;
  if (config.account_id !== account) return `it names the account "${config.account_id}"`;
  if (addresses.length !== 1 || addresses[0] !== host || config.workers_dev !== false)
    return `it would answer at ${addresses.join(', ') || 'no address of its own'}${config.workers_dev === false ? '' : ' and at a workers.dev address'}, not at ${host} alone`;
  const notOwn = databases.find(({ database_name: database }) => !database.endsWith('-preview'));
  if (notOwn) return `its database "${notOwn.database_name}" is not the preview’s own`;
  return undefined;
}
