import { setTimeout as pause } from 'node:timers/promises';
import { withoutValues } from './demo-code.mjs';
import { saysNucleateApp } from './dev-server.mjs';
import { production } from './published.mjs';

const retryableChapterStatuses = new Set([401, 502, 503, 504]);

/** @typedef {{ name: string, slug: string, country: string, leadEmail: string }} ChapterRequest */

/**
 * Fetches one live check URL with a 10 s timeout, separating transport errors from HTTP responses.
 * @param {typeof fetch} fetchIt
 * @param {string} url
 * @returns {Promise<{ response: Response, networkError: undefined } | { response: undefined, networkError: string }>}
 */
async function probeLive(fetchIt, url) {
  try {
    const response = await fetchIt(url, { signal: AbortSignal.timeout(10_000) });
    return { response, networkError: undefined };
  } catch (error) {
    return {
      response: undefined,
      networkError: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Waits until production answers healthy, confirms demo routes are absent (404), and confirms the
 * root page serves 200 without a `noindex` `X-Robots-Tag` header. Shares the `timeoutMs` deadline
 * across all three checks so transient cold-edge 5xx or network errors settle cleanly while
 * security/config regressions (e.g. non-5xx demo responses or `noindex`) fail immediately.
 * @param {object} options
 * @param {typeof fetch} options.fetch
 * @param {string} [options.origin]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.intervalMs]
 * @param {(ms: number) => Promise<unknown>} [options.wait]
 * @param {() => number} [options.now]
 */
export async function verifyProductionLive({
  fetch: fetchIt,
  origin = production,
  timeoutMs = 5 * 60_000,
  intervalMs = 5000,
  wait = (ms) => pause(ms),
  now = Date.now,
}) {
  const until = now() + timeoutMs;
  /** @type {string} */
  let last;
  for (;;) {
    try {
      const health = await fetchIt(`${origin}/api/health`, { signal: AbortSignal.timeout(10_000) });
      if (health.status === 200 && (await saysNucleateApp(health))) break;
      last = `status ${health.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (now() >= until) {
      throw new Error(
        `${origin}/api/health did not return 200 {"app":"nucleate.app"} in time (last: ${last}).`,
      );
    }
    await wait(intervalMs);
  }
  for (;;) {
    const { response: demo, networkError } = await probeLive(fetchIt, `${origin}/api/demo/people`);
    if (!demo) {
      if (now() < until) {
        await wait(intervalMs);
        continue;
      }
      throw new Error(
        `Production demo guard failed: GET ${origin}/api/demo/people failed (${networkError}).`,
      );
    }
    await demo.body?.cancel();
    if (demo.status === 404) break;
    if (demo.status >= 500 && now() < until) {
      await wait(intervalMs);
      continue;
    }
    throw new Error(
      `Production demo guard failed: GET ${origin}/api/demo/people returned ${demo.status}, expected 404.`,
    );
  }
  for (;;) {
    const { response: home, networkError } = await probeLive(fetchIt, `${origin}/`);
    if (!home) {
      if (now() < until) {
        await wait(intervalMs);
        continue;
      }
      throw new Error(`Production root check failed: GET ${origin}/ failed (${networkError}).`);
    }
    const robots = home.headers.get('X-Robots-Tag') ?? '';
    await home.body?.cancel();
    if (home.status === 200) {
      if (/noindex/i.test(robots)) {
        throw new Error(`Production root page returned X-Robots-Tag with noindex (${robots}).`);
      }
      break;
    }
    if (home.status >= 500 && now() < until) {
      await wait(intervalMs);
      continue;
    }
    throw new Error(
      `Production root check failed: GET ${origin}/ returned ${home.status}, expected 200.`,
    );
  }
}

/**
 * Extracts only the short `{ refused }` code from an error JSON response, never raw body text.
 * @param {Response | undefined} answer
 */
async function refusalCodeFrom(answer) {
  /** @type {unknown} */
  const body = await answer?.json().catch(() => undefined);
  return typeof body === 'object' &&
    body !== null &&
    'refused' in body &&
    typeof body.refused === 'string' &&
    body.refused.length <= 32
    ? body.refused
    : undefined;
}

/**
 * Sends one `POST /api/operator/chapters` request with Bearer auth and no `Origin` header.
 * @param {typeof fetch} fetchIt @param {string} origin @param {string} operatorToken @param {ChapterRequest} chapter
 */
async function postChapter(fetchIt, origin, operatorToken, chapter) {
  try {
    const answer = await fetchIt(`${origin}/api/operator/chapters`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${operatorToken}`,
        'Content-Type': 'application/json',
      },
      // `packages/shared/src/chapter.ts` (`newChapterSchema`) expects `lead`.
      body: JSON.stringify({
        name: chapter.name,
        slug: chapter.slug,
        country: chapter.country,
        lead: chapter.leadEmail,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
    return { answer, networkError: undefined };
  } catch (error) {
    return {
      answer: undefined,
      networkError: error instanceof Error ? error.message : String(error),
    };
  }
}

/** @param {string} literal */
const escapeRegex = (literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * Calls `POST /api/operator/chapters` if a chapter was requested, retrying briefly on transient
 * edge/secret propagation statuses (401/502/503/504). Never prints emails, tokens, or links.
 * @param {object} options
 * @param {typeof fetch} options.fetch
 * @param {string} [options.origin]
 * @param {string | undefined} options.operatorToken
 * @param {ChapterRequest | undefined} options.chapter
 * @param {string | undefined} [options.rawLeadEmail]
 * @param {(words: string) => void} options.say
 * @param {number} [options.retryMs]
 * @param {number} [options.intervalMs]
 * @param {(ms: number) => Promise<unknown>} [options.wait]
 * @param {() => number} [options.now]
 * @returns {Promise<{ status: 'skipped' | 'created' | 'exists' }>}
 */
export async function provisionChapterIfRequested({
  fetch: fetchIt,
  origin = production,
  operatorToken,
  chapter,
  rawLeadEmail,
  say,
  retryMs = 30_000,
  intervalMs = 3000,
  wait = (ms) => pause(ms),
  now = Date.now,
}) {
  if (!chapter) return { status: 'skipped' };
  if (!operatorToken) {
    throw new Error('Cannot create chapter: no operator token was planned for this deploy.');
  }
  const emailPattern = chapter.leadEmail ? new RegExp(escapeRegex(chapter.leadEmail), 'gi') : null;
  const trimmedRawEmail = rawLeadEmail?.trim();
  const redact = (/** @type {string} */ text) => {
    const withoutEmail = emailPattern ? text.replace(emailPattern, '[FIRST_LEAD_EMAIL]') : text;
    return withoutValues(withoutEmail, {
      OPERATOR_TOKEN: operatorToken,
      FIRST_LEAD_EMAIL_RAW: trimmedRawEmail,
    });
  };
  const until = now() + retryMs;
  for (;;) {
    const { answer, networkError } = await postChapter(fetchIt, origin, operatorToken, chapter);
    if (networkError !== undefined) {
      if (now() < until) {
        await wait(intervalMs);
        continue;
      }
      throw new Error(redact(`Chapter creation request failed: ${networkError}`));
    }
    if (answer.status === 201) {
      say(
        `Chapter "${chapter.name}" (${chapter.slug}) created at ${origin} and first lead invitation sent.`,
      );
      return { status: 'created' };
    }
    if (answer.status === 409) {
      say(`Chapter "${chapter.slug}" already exists at ${origin} — skipped chapter creation.`);
      return { status: 'exists' };
    }
    if (retryableChapterStatuses.has(answer.status) && now() < until) {
      await wait(intervalMs);
      continue;
    }
    const refused = await refusalCodeFrom(answer);
    const detail = refused ? ` (refused: ${refused})` : '';
    throw new Error(
      redact(
        `Chapter creation failed at ${origin}/api/operator/chapters with status ${answer.status}${detail}.`,
      ),
    );
  }
}
