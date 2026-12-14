// Offline-capable app shell service worker for nucleate.app (stories 12.1, 12.2 & 12.3).
// Caches ONLY the static app shell HTML and static assets (never API, auth, OAuth, MCP,
// export, or private endpoints). Member-scoped offline data lives in client storage so it
// can be wiped synchronously on sign-out, account switch, or access loss.

/**
 * Minimal service worker types so the project's DOM-targeted type checker validates this file
 * without pulling in conflicting WebWorker global lib declarations.
 * @typedef {{ claim: () => Promise<void> }} SwClients
 * @typedef {{ active?: unknown }} SwRegistration
 * @typedef {{
 *   waitUntil: (promise: Promise<unknown>) => void,
 *   addRoutes?: (rules: { condition: { urlPattern: { pathname: string } }; source: 'network' }[]) => Promise<void>,
 * }} SwExtendableEvent
 * @typedef {{ data?: { type?: unknown; urls?: unknown } | null }} SwMessageEvent
 * @typedef {{
 *   request: Request,
 *   respondWith: (response: Promise<Response> | Response) => void,
 * }} SwFetchEvent
 * @typedef {{
 *   location: Location,
 *   clients: SwClients,
 *   registration: SwRegistration,
 *   skipWaiting: () => Promise<void>,
 *   addEventListener: (type: string, listener: (event: unknown) => void) => void,
 * }} SwGlobal
 */

const sw = /** @type {SwGlobal} */ (/** @type {unknown} */ (self));

const SHELL_CACHE = 'nucleate-shell-v1';
const PRECACHE_URLS = ['/', '/manifest.webmanifest', '/icons/icon-192.png'];

/** Routes the service worker must never intercept or cache. */
const bypassPrefixes = [
  '/api/',
  '/oauth/',
  '/mcp/',
  '/.well-known/',
  '/authorize',
  '/sign-in',
  '/invitation',
  '/settings/unsubscribe',
];

const staticPrefixes = [
  '/assets/',
  '/icons/',
  '/src/',
  '/@vite/',
  '/@fs/',
  '/@id/',
  '/node_modules/',
];

const staticExact = new Set(['/manifest.webmanifest', '/favicon.ico', '/@react-refresh']);

/** @param {string} pathname */
function isBypassed(pathname) {
  return pathname === '/mcp' || bypassPrefixes.some((prefix) => pathname.startsWith(prefix));
}

/** @param {string} pathname */
function isStaticAsset(pathname) {
  return staticExact.has(pathname) || staticPrefixes.some((prefix) => pathname.startsWith(prefix));
}

/** @param {Response} response */
function canCache(response) {
  if (!response.ok || response.type !== 'basic') return false;
  const cacheControl = (response.headers.get('cache-control') ?? '').toLowerCase();
  return !cacheControl.includes('no-store');
}

/** @param {Request} request */
async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(request);
    const contentType = (fresh.headers.get('content-type') ?? '').toLowerCase();
    if (canCache(fresh) && contentType.includes('text/html')) {
      await cache.put('/', fresh.clone()).catch(() => undefined);
    }
    return fresh;
  } catch {
    const cached = await cache.match('/');
    if (cached) return cached;
    return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

/** @param {Request} request */
async function handleStaticAsset(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(request);
    if (canCache(fresh)) await cache.put(request, fresh.clone()).catch(() => undefined);
    return fresh;
  } catch {
    const cached = await cache.match(request, { ignoreVary: true });
    if (cached) return cached;
    throw new Error('Asset unavailable offline');
  }
}

sw.addEventListener('install', (event) => {
  const installEvent = /** @type {SwExtendableEvent} */ (event);
  if (typeof installEvent.addRoutes === 'function') {
    installEvent.waitUntil(
      installEvent
        .addRoutes(
          bypassPrefixes
            .map((prefix) => ({
              condition: { urlPattern: { pathname: prefix.endsWith('/') ? `${prefix}*` : prefix } },
              source: /** @type {const} */ ('network'),
            }))
            .concat({
              condition: { urlPattern: { pathname: '/mcp' } },
              source: /** @type {const} */ ('network'),
            }),
        )
        .catch(() => undefined),
    );
  }
  installEvent.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) =>
            fetch(url)
              .then((response) =>
                canCache(response) ? cache.put(url, response).catch(() => undefined) : undefined,
              )
              .catch(() => undefined),
          ),
        ),
      )
      .then(() => {
        // First-time installs activate immediately; updates stay in the waiting state until the
        // user confirms "Refresh" so nothing they are writing is lost (story 12.3).
        if (!sw.registration.active) return sw.skipWaiting();
        return undefined;
      }),
  );
});

sw.addEventListener('message', (event) => {
  const { data } = /** @type {SwMessageEvent} */ (event);
  if (data?.type === 'SKIP_WAITING') {
    void sw.skipWaiting();
    return;
  }
  if (data?.type === 'WARM_ASSETS' && Array.isArray(data.urls)) {
    const msgEvent = /** @type {SwExtendableEvent} */ (event);
    const urls = /** @type {unknown[]} */ (data.urls);
    const warm = caches.open(SHELL_CACHE).then((cache) =>
      Promise.all(
        urls.map(async (raw) => {
          if (typeof raw !== 'string') return;
          let url;
          try {
            url = new URL(raw, sw.location.origin);
          } catch {
            return;
          }
          if (
            url.origin !== sw.location.origin ||
            isBypassed(url.pathname) ||
            !isStaticAsset(url.pathname)
          ) {
            return;
          }
          if (await cache.match(url.href, { ignoreVary: true })) return;
          const response = await fetch(url.href).catch(() => undefined);
          if (response && canCache(response)) {
            await cache.put(url.href, response).catch(() => undefined);
          }
        }),
      ),
    );
    if (typeof msgEvent.waitUntil === 'function') msgEvent.waitUntil(warm);
  }
});

sw.addEventListener('activate', (event) => {
  const activateEvent = /** @type {SwExtendableEvent} */ (event);
  activateEvent.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((name) => name !== SHELL_CACHE).map((name) => caches.delete(name)),
        ),
      )
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener('fetch', (event) => {
  const fetchEvent = /** @type {SwFetchEvent} */ (event);
  const { request } = fetchEvent;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;
  if (isBypassed(url.pathname)) return;
  if (request.mode === 'navigate') {
    fetchEvent.respondWith(handleNavigation(request));
    return;
  }
  if (isStaticAsset(url.pathname)) {
    fetchEvent.respondWith(handleStaticAsset(request));
  }
});
