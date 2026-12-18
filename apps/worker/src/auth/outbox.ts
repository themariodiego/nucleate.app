import { createMiddleware } from 'hono/factory';
import { typedTheCode } from '../demo/door-code';
import { inboxTakes } from '../demo/inbox';
import { hasProductionMailConfig } from '../mail/origin';

// Outbound email rules:
// - In local and preview (where `__LOCAL_OR_PREVIEW__` is true): emails go to the D1 `outbox`
//   table (the local outbox for tests, or the preview's demo inbox behind the demo door's code
//   for demo addresses only). Nothing leaves the machine.
// - In production with Resend + HTTPS `APP_ORIGIN` configured: emails go through Resend (never
//   to `outbox`), with no demo door code needed.
// - Anywhere else (including unconfigured environments): routes answer 404 and write nothing.

/** Lets a request through where outbound email is active: local/preview outbox or configured production Resend. */
export const whereEmailIsKept = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (
    (__LOCAL_OR_PREVIEW__ && (c.env.ENVIRONMENT === 'local' || c.env.ENVIRONMENT === 'preview')) ||
    hasProductionMailConfig(c.env)
  ) {
    await next();
    return;
  }
  return c.notFound();
});

/**
 * Lets through whoever may trigger outbound email:
 * - In configured production: every caller (rate-limited per route; no preview door code).
 * - In local: every caller (`typedTheCode` lets local through).
 * - In preview: only a browser that has typed the demo door's code (401 before inspecting email).
 * - Anywhere else: 404.
 */
export const mayHaveEmailWritten = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  if (hasProductionMailConfig(c.env)) {
    await next();
    return;
  }
  if (__LOCAL_OR_PREVIEW__) return typedTheCode(c, next);
  return c.notFound();
});

/** Whether an email to this address is written to the D1 outbox (local and preview ONLY). */
export const outboxTakes = (env: Env, email: string): boolean =>
  __LOCAL_OR_PREVIEW__ &&
  (env.ENVIRONMENT === 'local' || env.ENVIRONMENT === 'preview') &&
  inboxTakes(env, email);

/** Whether an email to this address can be delivered here (local/preview outbox or production Resend). */
export const mailTakes = (env: Env, email: string): boolean =>
  hasProductionMailConfig(env) ||
  (__LOCAL_OR_PREVIEW__ &&
    (env.ENVIRONMENT === 'local' || env.ENVIRONMENT === 'preview') &&
    inboxTakes(env, email));
