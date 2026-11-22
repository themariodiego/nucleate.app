import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';

/** A token of the machine is 32 random bytes as 64 hex digits. Nothing limits guesses, so nothing shorter than half of that opens anything. */
const shortest = 32;

/**
 * Lets through the holder of one of the machine's tokens alone: the seed token, with which a
 * command resets the demo data, or the operator's, with which one starts a chapter. 401 without
 * it, and 404 where no real token is set. No browser carries one, and none is written to a log.
 */
export const holderOf = (name: 'SEED_TOKEN' | 'OPERATOR_TOKEN') =>
  createMiddleware<{ Bindings: Env }>(async (c, next) => {
    const token = c.env[name];
    if (!token || token.length < shortest) return c.notFound();
    return bearerAuth<{ Bindings: Env }>({ token })(c, next);
  });
