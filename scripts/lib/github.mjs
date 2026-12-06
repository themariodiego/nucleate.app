// Reads this repository's state from GitHub's REST API: runs, jobs, artifacts, rules. It only ever
// sends GET, so nothing here can change anything on GitHub.
//
// Each request is made by a second Node process, which is this same file run as a program. A
// builder's cloud session reaches GitHub only through its proxy, which adds the session's sign-in,
// and Node's `fetch` uses a proxy only if it was told to when the process started
// (`NODE_USE_ENV_PROXY`, Node 22.21 and newer). Telling the whole test run would send its calls to
// the local app through the proxy too. On GitHub's own machine there is no proxy and the run's
// token signs in; a token is sent in a header and never printed.
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const thisFile = fileURLToPath(import.meta.url);
const checkout = fileURLToPath(new URL('../..', import.meta.url));

/** GitHub could not be asked at all. The message says why in plain words, for a person to read. */
export class GitHubNotReached extends Error {}

/**
 * GitHub answered, and the file it pointed to could not be fetched. GitHub keeps an artifact's zip
 * file in a store on another host, and a machine may be allowed to reach GitHub and not that store:
 * a builder's cloud session is not. `store` is that host.
 */
export class FileStoreNotReached extends GitHubNotReached {
  /** @param {string} store @param {string} why */
  constructor(store, why) {
    super(
      `GitHub keeps this file in a store on another host, ${store}, and this machine could not ` +
        `reach it (${why}). Is this machine allowed to reach that host?`,
    );
    this.store = store;
  }
}

/**
 * This repository's `owner/name` on GitHub: what the run says on GitHub's machine, and where
 * `origin` points anywhere else.
 */
export async function repositoryOnGitHub() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const { stdout } = await exec('git', ['remote', 'get-url', 'origin'], { cwd: checkout }).catch(
    () => ({ stdout: '' }),
  );
  const [, name] = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\s*$/.exec(stdout) ?? [];
  if (!name) {
    throw new GitHubNotReached(
      'This checkout has no `origin` on GitHub, so there is no repository to ask GitHub about.',
    );
  }
  return name;
}

/**
 * Asks GitHub for one thing about this repository: `/actions/runs`, `/rules/branches/main`.
 * Answers with the status and what came back: JSON as a value, anything else as text. With
 * `saveTo`, what came back is saved as that file instead, as an artifact's zip file has to be.
 * Throws `GitHubNotReached` when no answer came, and `FileStoreNotReached` when GitHub answered and
 * the store it keeps the file in did not. An answer that refuses is an answer: read its status, or
 * put it in words with `refusal`. No answer within `within` milliseconds, a minute unless said
 * otherwise, is GitHub not reached.
 * @param {string} path
 * @param {{ saveTo?: string, within?: number }} [options]
 * @returns {Promise<{ status: number, body: unknown }>}
 */
export async function readGitHub(path, { saveTo, within = 60_000 } = {}) {
  const url = `https://api.github.com/repos/${await repositoryOnGitHub()}${path}`;
  const asked = [thisFile, url, String(within), ...(saveTo ? [saveTo] : [])];
  const { stdout } = await exec(process.execPath, asked, {
    env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' },
    maxBuffer: 64 * 1024 * 1024,
  });
  /** @type {unknown} */
  const answer = JSON.parse(stdout);
  if (typeof answer === 'object' && answer !== null && 'status' in answer) {
    return { status: Number(answer.status), body: 'body' in answer ? answer.body : undefined };
  }
  const said = typeof answer === 'object' && answer !== null ? answer : {};
  const why = 'unreached' in said ? String(said.unreached) : 'no answer';
  if ('store' in said) throw new FileStoreNotReached(String(said.store), why);
  throw new GitHubNotReached(
    `GitHub could not be reached (${why}). Is this machine online, and may it reach api.github.com?`,
  );
}

/**
 * An answer that is not the thing asked for, in plain words with GitHub's own.
 * @param {string} what what was asked for, such as "the runs of the checks"
 * @param {{ status: number, body: unknown }} answer
 */
export function refusal(what, { status, body }) {
  const said =
    typeof body === 'object' && body !== null && 'message' in body ? String(body.message) : '';
  const why =
    status === 401 || status === 403
      ? 'GitHub did not let this machine read'
      : status === 404 || status === 410
        ? 'GitHub no longer has, or never had,'
        : 'GitHub failed to give';
  return `${why} ${what} (status ${status}${said && `: “${said}”`}).`;
}

/**
 * An address on GitHub without the name of the account, which no video shows.
 * @param {string} address
 */
export const withoutAccount = (address) => address.replace(/github\.com\/[^/]+\//, 'github.com/…/');

/**
 * GitHub occasionally answers a metadata GET with a brief 503. Make one fresh read inside
 * the original timeout. Leave explicit server retry instructions to the caller.
 * @param {string} url
 * @param {RequestInit} options
 */
export async function fetchMetadata(url, options) {
  const response = await fetch(url, options);
  if (response.status !== 503 || response.headers.has('retry-after')) return response;
  await response.body?.cancel();
  await delay(1000, undefined, { signal: options.signal ?? undefined });
  return fetch(url, options);
}

// Run as a program: one resource, answered on standard output as JSON.
if (process.argv[1] === thisFile) {
  const [url = '', within, saveTo] = process.argv.slice(2);
  const token = process.env.GITHUB_TOKEN;
  const signal = AbortSignal.timeout(Number(within) || 60_000);
  /** @type {string | undefined} */
  let store;
  try {
    /** @type {RequestInit} */
    const options = {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      // For a file, GitHub answers with the address it can be fetched from for the next minute, in
      // a store on another host. That step is taken here by hand, so that a store this machine may
      // not reach is told apart from GitHub not answering. The address signs itself: no token.
      redirect: saveTo ? 'manual' : 'follow',
      signal,
    };
    let response = saveTo ? await fetch(url, options) : await fetchMetadata(url, options);
    const address = saveTo ? response.headers.get('location') : null;
    if (address) {
      store = new URL(address).host;
      response = await fetch(address, { signal });
    }
    /** @type {unknown} */
    let body;
    if (saveTo && response.ok) await writeFile(saveTo, Buffer.from(await response.arrayBuffer()));
    else if (response.headers.get('content-type')?.includes('json')) body = await response.json();
    else body = await response.text();
    process.stdout.write(JSON.stringify({ status: response.status, body }));
  } catch (error) {
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    process.stdout.write(JSON.stringify({ unreached: String(cause), store }));
  }
}
