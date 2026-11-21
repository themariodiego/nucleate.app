import { isDoorCode } from '@nucleate/shared';
import { and, eq, gt, lte } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { hashOf, newId } from '../auth/session';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { demoDevices } from '../directory/schema';

interface Demo {
  Bindings: Env;
}

// The demo door's code (answer A18, docs/ARCHITECTURE.md, section 4). Outside the local app the
// door opens only for a browser that has typed the code once. A deploy hands the code over as the
// variable `DEMO_CODE`, which the product owner reads in the Cloudflare dashboard and which is in
// no file (scripts/deploy-preview.mjs). The right code is answered with a proof, kept in a cookie.
//
// Nothing limits tries (question Q44). The lock is the code: a deploy makes it of sixty random
// bits, and the door takes no code of another form, so one that was made by hand opens nothing.
// A wrong try costs a comparison and no write, and nobody can keep anybody else out by trying.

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

/** The code the door has, where it is one of the form a deploy makes. Anything else is no code. */
const codeOf = ({ DEMO_CODE: held }: Env) =>
  held !== undefined && isDoorCode(held) ? held : undefined;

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
 * Takes what was typed into the demo page's field: 204 and a proof for the right code, 401 for a
 * wrong one and for none alike. The directory is written to for the right code only.
 */
export async function takeTheCode(c: Context<Demo>) {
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
