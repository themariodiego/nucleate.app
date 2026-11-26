import { createMiddleware } from 'hono/factory';

/**
 * Lets a request that changes something through only when a page of the app itself made it: 403
 * for any other. A browser says where a request comes from and a page cannot change it, so no
 * other site can make a visitor's browser do here what only the visitor may do: sign in or out,
 * approve something, or write anything. The preview and the link hub are on the same site as
 * production, so the cookie's own rule would let theirs through.
 *
 * A request that only reads, GET or HEAD, passes: a browser does not say where those come from.
 * One GET is no reading: a websocket is opened with a GET, and a browser does say where that
 * comes from, so a tab's socket (story 3.2) is taken from the app's own page alone like a change.
 * Every route of the app's API stands behind this (index.ts), and so does the demo door.
 */
export const fromOwnPage = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const websocket = c.req.header('Upgrade') === 'websocket';
  const reads = (c.req.method === 'GET' || c.req.method === 'HEAD') && !websocket;
  if (!reads && c.req.header('Origin') !== new URL(c.req.url).origin) return c.body(null, 403);
  await next();
});
