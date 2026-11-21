import { createMiddleware } from 'hono/factory';

/**
 * Lets through a request that a page of the app itself made: 403 for any other. A browser says
 * where a request comes from and a page cannot change it, so no other site can make a visitor's
 * browser do here what only the visitor may do: be signed in, or approve something.
 */
export const fromOwnPage = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (c.req.header('Origin') !== new URL(c.req.url).origin) return c.body(null, 403);
  await next();
});
