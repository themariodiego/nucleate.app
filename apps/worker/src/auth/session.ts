import { eq, lte, or } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { routePath } from 'hono/route';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { sessions } from '../directory/schema';

const day = 24 * 60 * 60 * 1000;
/** A session ends thirty days after it was last used. */
const lifetime = 30 * day;

// Sent as `__Host-session`. The browser keeps such a cookie for this exact host and over HTTPS
// only, so the preview, which is on the same domain as production, can never hand it a session.
// Scripts cannot read it, and it does not travel with a request that another site makes.
const name = 'session';
const kept = { prefix: 'host', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' } as const;

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * What the directory keeps of a session's id, and of anything else that opens something for
 * whoever holds it: what a browser would send is not stored. The one exception is the outbox of
 * the local app, which holds the sign-in links a test reads (directory/schema.ts).
 */
export async function hashOf(id: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id))));
}

/** A new id that cannot be guessed: 32 random bytes as 64 hex digits. */
export const newId = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/**
 * Whether what a cookie carries has the form of a session id: 64 hex digits, as `startSession`
 * makes them. Anything else is not a session, and the directory is not asked about it.
 */
const hasFormOfId = (sent: string | undefined): sent is string =>
  sent !== undefined && /^[0-9a-f]{64}$/.test(sent);

/**
 * Signs this browser in as a user. Every way in ends here: the email link, and the demo door of
 * local and preview builds. There is no other way to be signed in.
 *
 * The session this browser had before ends with it, whoever's it was, so signing in again never
 * leaves a session behind that nobody can sign out of. Sessions that have run out and were never
 * shown again go in the same step.
 */
export async function startSession(c: Context<{ Bindings: Env }>, userId: string): Promise<void> {
  const id = newId();
  const now = clock.now().getTime();
  const before = getCookie(c, name, kept.prefix);
  const directory = openDirectory(c.env);
  const ranOut = lte(sessions.expiresAt, new Date(now));
  await directory.batch([
    directory
      .delete(sessions)
      .where(hasFormOfId(before) ? or(ranOut, eq(sessions.idHash, await hashOf(before))) : ranOut),
    directory.insert(sessions).values({
      idHash: await hashOf(id),
      userId,
      expiresAt: new Date(now + lifetime),
      createdAt: new Date(now),
    }),
  ]);
  setCookie(c, name, id, { ...kept, maxAge: lifetime / 1000 });
}

/** Signs this browser out. The session is deleted, so a copy of its cookie is worth nothing. */
export async function endSession(c: Context<{ Bindings: Env }>): Promise<void> {
  const id = getCookie(c, name, kept.prefix);
  if (hasFormOfId(id)) {
    await openDirectory(c.env)
      .delete(sessions)
      .where(eq(sessions.idHash, await hashOf(id)));
  }
  deleteCookie(c, name, kept);
}

/** Revokes every active session for one user across all browsers and clears the current cookie. */
export async function endAllSessions<E extends { Bindings: Env }>(
  c: Context<E>,
  userId: string,
): Promise<void> {
  await openDirectory(c.env).delete(sessions).where(eq(sessions.userId, userId));
  deleteCookie(c, name, kept);
}

/** Lets a request through only with a live session, and tells what follows whose it is. Otherwise 401. */
export const signedIn = createMiddleware<{ Bindings: Env; Variables: { userId: string } }>(
  async (c, next) => {
    const id = getCookie(c, name, kept.prefix);
    if (id === undefined) return c.body(null, 401);
    // A reply for one member can reach a browser that already holds another session.
    // A native profile image carries no expected-member header. Like a bound read,
    // its response must leave cookie maintenance to an ordinary session check.
    const photoRead =
      (c.req.method === 'GET' || c.req.method === 'HEAD') &&
      routePath(c, -1) === '/api/c/:chapter/photos/:id';
    const keepCookie = photoRead || Boolean(c.req.header('X-Expected-Member'));
    const refuse = () => {
      if (!keepCookie) deleteCookie(c, name, kept);
      return c.body(null, 401);
    };
    if (!hasFormOfId(id)) return refuse();
    const directory = openDirectory(c.env);
    const mine = eq(sessions.idHash, await hashOf(id));
    const session = await directory.select().from(sessions).where(mine).get();
    const now = clock.now().getTime();
    if (!session || session.expiresAt.getTime() <= now) {
      if (session) await directory.delete(sessions).where(mine);
      return refuse();
    }
    const left = session.expiresAt.getTime() - now;
    // Renew both halves together on an ordinary visit. Advancing just the directory here
    // would suppress the next ordinary cookie renewal.
    if (!keepCookie && left < lifetime - day) {
      await directory
        .update(sessions)
        .set({ expiresAt: new Date(now + lifetime) })
        .where(mine);
      setCookie(c, name, id, { ...kept, maxAge: lifetime / 1000 });
    }
    c.set('userId', session.userId);
    await next();
  },
);
