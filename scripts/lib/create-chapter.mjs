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

/** Matches `packages/shared/src/chapter.ts` so scripts reject bad inputs before calling Cloudflare. */
const slugForm = /^(?=.{2,32}$)[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const oneLinePlainText = /^[^\p{Cc}\u2028\u2029]+$/u;
const emailForm = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const reservedSlugs = new Set([
  ...['api', 'assets', 'authorize', 'components', 'demo', 'mcp', 'oauth', 'sign-in', 'ws'],
  ...['about', 'admin', 'help', 'invitation', 'new', 'nucleate', 'privacy', 'settings', 'terms'],
]);

/**
 * Validates and normalizes an email address (trimmed, lowercased, single `@`, valid local/domain
 * parts, length <= 254, no whitespace or control characters).
 * Never echoes the address in error messages so personal data stays out of CI logs.
 * @param {string} value
 * @param {string} [label]
 * @returns {string}
 */
export function normalizeEmail(value, label = 'email address') {
  const normalized = value.trim().toLowerCase();
  const atIndex = normalized.indexOf('@');
  const local = atIndex > 0 ? normalized.slice(0, atIndex) : '';
  const domain = atIndex > 0 ? normalized.slice(atIndex + 1) : '';
  const hasValidDomain =
    domain.length > 0 &&
    !domain.includes('@') &&
    !domain.startsWith('.') &&
    !domain.endsWith('.') &&
    !domain.includes('..') &&
    domain.includes('.');
  if (
    normalized.length === 0 ||
    normalized.length > 254 ||
    local.length > 64 ||
    !oneLinePlainText.test(normalized) ||
    !emailForm.test(normalized) ||
    !hasValidDomain
  ) {
    throw new Error(`The ${label} is not a valid email address.`);
  }
  return normalized;
}

/**
 * Validates and normalizes the four fields required to start a chapter.
 * Never echoes the lead email in error messages so personal data stays out of CI logs.
 * @param {{ name: string, slug: string, country: string, leadEmail: string }} raw
 */
export function chapterCreationArgs(raw) {
  const name = raw.name.trim();
  const slug = raw.slug.trim();
  const country = raw.country.trim().toUpperCase();

  if (name.length < 1 || name.length > 60 || !oneLinePlainText.test(name)) {
    throw new Error('Chapter name must be 1 to 60 characters on one line.');
  }
  if (!slugForm.test(slug)) {
    throw new Error(
      'Chapter slug must be 2 to 32 lowercase letters, digits, and single hyphens, starting with a letter.',
    );
  }
  if (reservedSlugs.has(slug)) {
    throw new Error(`The chapter slug "${slug}" is reserved for the app itself. Choose another.`);
  }
  if (!/^[A-Z]{2}$/.test(country) || !homeCurrencyOf(country)) {
    throw new Error(
      `Chapter country "${country}" must be a valid two-letter ISO 3166-1 code with a currency (for example, DK).`,
    );
  }
  const leadEmail = normalizeEmail(raw.leadEmail, 'chapter lead email');
  return { name, slug, country, leadEmail };
}
