/** What every answer carries, a page and an answer of the API alike. */
const everywhere = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // A year, for this host alone: the other hosts of the domain are not this app's to speak for.
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=()',
};

/**
 * How long a page or a file of the web app may be kept: by anyone, and never used again without
 * asking whether it has changed. It is what Cloudflare says by itself of every file it serves
 * beside a Worker; the app says it in its own words because it adds to it for a page.
 */
const keptAndAskedAgain = 'public, max-age=0, must-revalidate';

/**
 * The headers of the web app's pages. Everything a page loads comes from the app's own address and
 * nothing is written into a page: no inline script, no inline style. The one exception is a
 * picture carried in the page itself (`data:`), which is how the logo and the orb's grain arrive.
 *
 * `no-transform` says the same of the way to the browser: nobody between the app and the browser
 * may change a page. Cloudflare stands there, before every address of the domain, and without the
 * word it writes a script from another origin into each page (its Web Analytics, switched on by
 * default). With the word it may not compress the page either, so only a page says it: the page is
 * some hundred bytes, and holds nothing but the addresses of its script and its styles.
 */
export const pageHeaders = {
  ...everywhere,
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Cache-Control': `${keptAndAskedAgain}, no-transform`,
};

/**
 * What a file that a page loads, a script or a stylesheet, is served with in place of a page's
 * header of the same name. A file carries a page's other headers. Cloudflare may compress it, and
 * should: there is nothing in a script that it adds to.
 */
export const fileHeaders = { 'Cache-Control': keptAndAskedAgain };

/**
 * Headers for the service worker and web app manifest: always revalidated (`no-cache`) so browser
 * update checks see new releases immediately, and an explicit manifest MIME type.
 */
export const pwaFileHeaders: Record<string, Record<string, string>> = {
  '/sw.js': { 'Cache-Control': 'no-cache' },
  '/manifest.webmanifest': {
    'Cache-Control': 'no-cache',
    'Content-Type': 'application/manifest+json',
  },
};

/**
 * Whether a `Cache-Control` forbids whoever passes an answer on to change it: it says
 * `no-transform`, among whatever else it says.
 */
export const forbidsChange = (cacheControl: string | null | undefined) =>
  (cacheControl ?? '').split(',').some((said) => said.trim().toLowerCase() === 'no-transform');

/** The headers of every answer of the API: data, never a page, and never kept by a cache. */
export const apiHeaders = {
  ...everywhere,
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};

/** Added to both where the app is not the real one: search engines leave the preview alone. */
export const notIndexed = { 'X-Robots-Tag': 'noindex, nofollow' };
