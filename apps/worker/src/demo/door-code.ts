import { and, eq, gt, lte, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { hashOf, newId } from '../auth/session';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { demoDevices, tries } from '../directory/schema';

interface Demo {
  Bindings: Env;
}

// The demo door's code (answer A18, docs/ARCHITECTURE.md, section 4). Outside the local app the
// door opens only for a browser that has typed the code once. A deploy hands the code over as the
// variable `DEMO_CODE`, which the product owner reads in the Cloudflare dashboard and which is in
// no file (scripts/deploy-preview.mjs). The right code is answered with a proof, kept in a cookie.

/** A deploy makes a code of twelve letters and digits in three groups. Nothing shorter opens anything. */
const shortestCode = 12;
/** Everybody together may type a code ten times in ten minutes: a code is not found by trying. */
const typing = { limit: 10, window: 10 * 60_000 };
/** A browser keeps its proof for a year, through every deploy, and until the code changes. */
const lifetime = 365 * 24 * 60 * 60_000;

// Sent as `__Host-demo-door`: kept for this exact host, over HTTPS, where no script can read it,
// and sent with nothing that another site makes the browser ask.
const name = 'demo-door';
const held = {
  prefix: 'host',
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'Strict',
} as const;

const codeOf = (env: Env) =>
  env.DEMO_CODE !== undefined && env.DEMO_CODE.length >= shortestCode ? env.DEMO_CODE : undefined;

/**
 * What the directory keeps of a proof: a hash of it and of the code together. So nothing a browser
 * could send is stored, and a proof is good only for the code it was given for.
 */
const keptOf = (proof: string, code: string) => hashOf(`${proof}:${code}`);

/**
 * Whether two texts are the same, in a time that says nothing about where they differ or how long
 * either is: their hashes are compared, which are of one length whatever was typed.
 */
async function same(typed: string, code: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [one, other] = await Promise.all([hashOf(typed), hashOf(code)]);
  return crypto.subtle.timingSafeEqual(encoder.encode(one), encoder.encode(other));
}

/**
 * Counts one more try at the code, and says whether it is one too many. One statement counts and
 * answers, so tries that arrive together are each counted. The count is everybody's: a stranger
 * who tries without end keeps the field shut for a browser that has no proof yet, and no other.
 */
async function oneTooMany(env: Env): Promise<boolean> {
  const now = clock.now().getTime();
  const over = sql`${tries.since} <= ${now - typing.window}`;
  const counted = await openDirectory(env)
    .insert(tries)
    .values({ what: 'demo-code', since: now, count: 1 })
    .onConflictDoUpdate({
      target: tries.what,
      set: {
        since: sql`CASE WHEN ${over} THEN ${now} ELSE ${tries.since} END`,
        count: sql`CASE WHEN ${over} THEN 1 ELSE ${tries.count} + 1 END`,
      },
    })
    .returning({ count: tries.count })
    .get();
  return counted.count > typing.limit;
}

/**
 * Takes what was typed into the demo page's field: 204 and a proof for the right code, 401 for a
 * wrong one and for none alike, and 429 for any, the right one too, once too many were tried.
 */
export async function takeTheCode(c: Context<Demo>) {
  if (await oneTooMany(c.env)) return c.body(null, 429);
  const sent: unknown = await c.req.json().catch(() => undefined);
  const code = codeOf(c.env);
  // Where no code is set the same work is done, and nothing opens.
  const right = await same(typeof sent === 'string' ? sent : '', code ?? '');
  if (!right || code === undefined) return c.body(null, 401);
  const proof = newId();
  const now = clock.now().getTime();
  const directory = openDirectory(c.env);
  await directory.batch([
    directory.delete(demoDevices).where(lte(demoDevices.createdAt, new Date(now - lifetime))),
    directory
      .insert(demoDevices)
      .values({ proofHash: await keptOf(proof, code), createdAt: new Date(now) }),
  ]);
  setCookie(c, name, proof, { ...held, maxAge: lifetime / 1000 });
  return c.body(null, 204);
}

/**
 * The one check in the demo door: lets a request through in the local app, and anywhere else only
 * from a browser that holds a proof for the code as it is now. 401 otherwise, whatever was sent.
 */
export const typedTheCode = createMiddleware<Demo>(async (c, next) => {
  if (c.env.ENVIRONMENT === 'local') return next();
  const proof = getCookie(c, name, held.prefix);
  const code = codeOf(c.env);
  if (proof !== undefined && code !== undefined) {
    const young = gt(demoDevices.createdAt, new Date(clock.now().getTime() - lifetime));
    const known = await openDirectory(c.env)
      .select()
      .from(demoDevices)
      .where(and(eq(demoDevices.proofHash, await keptOf(proof, code)), young))
      .get();
    if (known) return next();
  }
  // A proof that is no longer good is not kept in the browser either.
  if (proof !== undefined) deleteCookie(c, name, held);
  return c.body(null, 401);
});
