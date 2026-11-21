import { account } from './published.mjs';

const api = `https://api.cloudflare.com/client/v4/accounts/${account}`;

/**
 * Asks Cloudflare's API about the project's account, with the account's token and nothing else:
 * what Wrangler's own two-step upload of files cannot do from a cloud session, a plain request
 * can. In a cloud session the session's proxy signs the request, and the token named here is a
 * stand-in that never leaves the machine; anywhere else it comes from `CLOUDFLARE_API_TOKEN`.
 * @param {string} path what is asked, from the account on: `/r2/buckets`
 * @param {{ method?: string, headers?: Record<string, string>, body?: string | Uint8Array<ArrayBuffer> | FormData }} [request]
 */
export function cloudflare(path, { method = 'GET', headers = {}, body } = {}) {
  const token = process.env.CLOUDFLARE_API_TOKEN ?? 'signed-by-the-session-proxy';
  return fetch(`${api}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...headers },
    ...(body !== undefined && { body }),
  });
}

/**
 * What Cloudflare answered with, or an error that says in Cloudflare's words why it did not.
 * @param {Response} answer @param {string} doing what was being done, for the error: `Creating the bucket`
 * @returns {Promise<unknown>}
 */
export async function resultOf(answer, doing) {
  /** @type {unknown} */
  const read = await answer.json().catch(() => ({}));
  const said =
    /** @type {{ success?: boolean, result?: unknown, errors?: { code: number, message: string }[] }} */ (
      read
    );
  if (answer.ok && said.success) return said.result;
  const why = (said.errors ?? []).map(({ code, message }) => `${message} (${code})`).join('; ');
  throw new Error(`${doing} failed with status ${answer.status}${why ? `: ${why}` : ''}.`);
}
