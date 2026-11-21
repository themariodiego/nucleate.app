import { createMiddleware } from 'hono/factory';

/**
 * Lets a request through in the environments named. Anywhere else, and where no environment is
 * named at all, the route answers 404, as if it did not exist. What says which environment the
 * Worker runs in is `ENVIRONMENT` (docs/ARCHITECTURE.md, section 11).
 */
export const servedIn = (...environments: string[]) =>
  createMiddleware<{ Bindings: Env }>(async (c, next) => {
    if (!environments.includes(c.env.ENVIRONMENT ?? '')) return c.notFound();
    await next();
  });
