import { homeCurrencyOf } from '../../packages/shared/src/home-currency.ts';

const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Validates and normalizes the optional `--origin` flag for `pnpm chapter:create`.
 * Allows `https://` origins (for live production deployments) and `http://localhost` /
 * `http://127.0.0.1` / `http://[::1]` (for explicit local testing), with no credentials,
 * path, query, or fragment.
 * @param {string} raw
 * @returns {string | undefined}
 */
export function parseRemoteOrigin(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = URL.parse(trimmed);
  if (!parsed) return undefined;
  if (parsed.username || parsed.password) return undefined;
  if ((parsed.pathname !== '/' && parsed.pathname !== '') || parsed.search || parsed.hash) {
    return undefined;
  }
  if (parsed.protocol === 'https:' && parsed.hostname) return parsed.origin;
  if (parsed.protocol === 'http:' && localHosts.has(parsed.hostname)) return parsed.origin;
  return undefined;
}

/** Whether a normalized origin points at a local dev loopback host rather than a live HTTPS deployment. @param {string} origin */
export function isLocalOrigin(origin) {
  const parsed = URL.parse(origin);
  return parsed !== null && parsed.protocol === 'http:' && localHosts.has(parsed.hostname);
}

/**
 * Formats the plain-English confirmation printed by `pnpm chapter:create` on HTTP 201.
 * Never includes any operator token, invitation token, or link.
 * @param {{ name: string, slug: string, country: string, lead: string, origin: string, remote: boolean }} created
 */
export function formatChapterCreated({ name, slug, country, lead, origin, remote }) {
  const home = country.toUpperCase();
  const liveEmail = remote && !isLocalOrigin(origin);
  const deliveryLine = liveEmail
    ? `The invitation email was sent to ${lead}.\n`
    : 'No email leaves this machine: the invitation is in the local app’s outbox.\n';
  return (
    `Created the chapter ${name} at ${origin}/${slug}.\n` +
    `It starts in ${homeCurrencyOf(home)}, the currency of its home country (${home}). ` +
    'A lead can choose another in its settings.\n' +
    `Invited ${lead} to lead it. The invitation is the only way in, and works once, ` +
    'within 14 days.\n' +
    deliveryLine +
    `You are not a member of ${name}, and the operator’s token opens nothing of it.\n`
  );
}
