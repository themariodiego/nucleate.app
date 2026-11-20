/** What every answer carries, a page and an answer of the API alike. */
const everywhere = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // A year, for this host alone: the other hosts of the domain are not this app's to speak for.
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=()',
};

/**
 * The headers of the web app's pages and files. Everything a page loads comes from the app's own
 * address and nothing is written into a page: no inline script, no inline style. The one exception
 * is a picture carried in the page itself (`data:`), which is how the logo and the orb's grain arrive.
 */
export const pageHeaders = {
  ...everywhere,
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

/** The headers of every answer of the API: data, never a page, and never kept by a cache. */
export const apiHeaders = {
  ...everywhere,
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};

/** Added to both where the app is not the real one: search engines leave the preview alone. */
export const notIndexed = { 'X-Robots-Tag': 'noindex, nofollow' };
