import { createMiddleware } from 'hono/factory';

/**
 * Lets a request that changes something through only when a page of the app itself made it: 403
 * for any other. A browser says where a request comes from and a page cannot change it, so no
 * other site can make a visitor's browser do here what only the visitor may do: sign in or out,
 * approve something, or write anything. The preview and the link hub are on the same site as
 * production, so the cookie's own rule would let theirs through.
 *
 * A request that only reads, GET or HEAD, passes: a browser does not say where those come from.
 * Every route of the app's API stands behind this (index.ts), and so does the demo door.
 */
export const fromOwnPage = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const reads = c.req.method === 'GET' || c.req.method === 'HEAD';
  if (!reads && c.req.header('Origin') !== new URL(c.req.url).origin) return c.body(null, 403);
  await next();
});
