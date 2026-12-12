// Installable service worker for nucleate.app (story 12.1).
// Keeps installation minimal and safe; story 12.2 extends the fetch handler with offline caching.

/**
 * Minimal service worker types so the project's DOM-targeted type checker validates this file
 * without pulling in conflicting WebWorker global lib declarations.
 * @typedef {{ claim: () => Promise<void> }} SwClients
 * @typedef {{ waitUntil: (promise: Promise<unknown>) => void }} SwExtendableEvent
 * @typedef {{ method: string, url: string }} SwRequest
 * @typedef {{ request: SwRequest }} SwFetchEvent
 * @typedef {{
 *   location: Location,
 *   clients: SwClients,
 *   skipWaiting: () => Promise<void>,
 *   addEventListener: (type: string, listener: (event: unknown) => void) => void,
 * }} SwGlobal
 */

const sw = /** @type {SwGlobal} */ (/** @type {unknown} */ (self));

/** Routes the service worker must never intercept or cache. */
const bypassPrefixes = ['/api/', '/oauth/', '/mcp/', '/.well-known/'];

sw.addEventListener('install', (event) => {
  const installEvent = /** @type {SwExtendableEvent} */ (event);
  installEvent.waitUntil(sw.skipWaiting());
});

sw.addEventListener('activate', (event) => {
  const activateEvent = /** @type {SwExtendableEvent} */ (event);
  activateEvent.waitUntil(sw.clients.claim());
});

sw.addEventListener('fetch', (event) => {
  const { request } = /** @type {SwFetchEvent} */ (event);
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;
  // Never intercept API, demo, auth, or connector routes.
  if (url.pathname === '/mcp' || bypassPrefixes.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }
  // Pass-through: browser handles network fetch directly; story 12.2 adds offline caching here.
});
