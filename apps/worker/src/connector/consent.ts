import { AuthorizationError, type AuthRequest } from '@cloudflare/workers-oauth-provider';
import {
  consentDecisionSchema,
  type ConnectorScope,
  type Consent,
  type ConsentAnswer,
} from '@nucleate/shared';
import { normalizeConnectorScopes, type ConnectorStatus } from '@nucleate/shared/connector';
import { Hono, type Context } from 'hono';
import type { InChapter } from '../api/api';
import {
  rateLimitBucket,
  rateLimitRules,
  takeRateLimit,
  tooManyRequestsResponse,
} from '../auth/rate-limit';
import { hashOf } from '../auth/session';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import { servedIn } from '../environment';
import { claudeCallback, connectorHelpers, mayBeSentAccess, type Approval } from './connector';
import { connectorRecords, lastUsedAtOf, recordRevocation, revokedAtOf } from './records';

/** A request to connect that cannot be used: the library says why, and the screen says so. */
const unusable = (error: unknown) => {
  if (!(error instanceof AuthorizationError)) throw error;
  return error;
};

/**
 * A request must carry a code challenge, whoever sends it. The library asks one of a client
 * without a secret and lets a client with a secret leave it out; here nobody leaves it out. The
 * request is otherwise right, so its client is told, at its own address.
 */
const withCodeChallenge = (request: AuthRequest) => {
  if (request.codeChallenge) return request;
  const { redirectUri, issuer } = request;
  throw new AuthorizationError('invalid_request', {
    description: 'A code challenge is required.',
    redirectUri,
    ...(request.state && { state: request.state }),
    ...(issuer && { issuer }),
  });
};

/**
 * Normalizes requested scopes: omitted/empty defaults to the full supported set; an explicit
 * subset is honored as requested without escalating; unknown scopes are rejected with
 * `invalid_scope` back to the client's validated callback.
 */
const withScopes = (request: AuthRequest): AuthRequest => {
  const scopes = normalizeConnectorScopes(request.scope);
  if (scopes) return { ...request, scope: scopes };
  const { redirectUri, issuer } = request;
  throw new AuthorizationError('invalid_scope', {
    description: 'One or more requested scopes are not supported.',
    redirectUri,
    ...(request.state && { state: request.state }),
    ...(issuer && { issuer }),
  });
};

/** The library ties a consent screen to the browser it was opened in with a cookie of its own. */
function keepCookies(c: Context, headers: Headers) {
  for (const cookie of headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true });
}

/**
 * Whom a consent screen was opened for, kept beside the library's own record of it for the ten
 * minutes the screen lasts, under a hash of its handle. The screen says as whom the person
 * answers, so an answer counts only from that member: not from somebody who signed in to the same
 * browser after the screen was opened.
 */
function shownTo(c: Context<InChapter>, handle: string) {
  const kept = connectorRecords(c.env);
  const whom = `${c.var.userId} in ${c.var.chapter.id}`;
  const key = async () => `shown-to:${await hashOf(handle)}`;
  return {
    keep: async () => kept.put(await key(), whom, { expirationTtl: 600 }),
    /** Whether the screen was opened for the member who is answering now. */
    isAnswering: async () => (await kept.get(await key())) === whom,
  };
}

/**
 * Ends everything one member approved in one chapter: every client they let in there is refused
 * from the next request on. A member withdraws their own, and a lead's pause or removal ends them.
 */
async function* chapterGrants(
  oauth: ReturnType<typeof connectorHelpers>,
  { userId, chapterId }: Approval,
  revokedAt?: number | null,
) {
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, { ...(cursor && { cursor }) });
    for (const { id, metadata } of page.items) {
      const kept = metadata as Partial<Pick<Approval, 'chapterId' | 'approvedAt'>> | undefined;
      if (kept?.chapterId !== chapterId) continue;
      if (revokedAt !== undefined && revokedAt !== null && (kept.approvedAt ?? 0) <= revokedAt) {
        continue;
      }
      yield id;
    }
    cursor = page.cursor;
  } while (cursor);
}

export async function endApprovals(env: Env, origin: string, approval: Approval) {
  // Record an irreversible disconnect watermark first so every existing access token and in-flight
  // refresh stops working immediately even if grant cleanup hits a transient error.
  await recordRevocation(env, approval.userId, approval.chapterId);
  const oauth = connectorHelpers(env, origin);
  for await (const id of chapterGrants(oauth, approval))
    await oauth.revokeGrant(id, approval.userId);
}

/** Reads whether one member currently holds active Claude connector grants in one chapter. */
export async function connectorStatusOf(
  env: Env,
  origin: string,
  userId: string,
  chapterId: string,
): Promise<ConnectorStatus> {
  const oauth = connectorHelpers(env, origin);
  const revokedAt = await revokedAtOf(env, userId, chapterId);
  const activeGrants: string[] = [];
  for await (const id of chapterGrants(oauth, { userId, chapterId }, revokedAt)) {
    activeGrants.push(id);
  }
  const approvalCount = activeGrants.length;
  const lastUsedAt = approvalCount > 0 ? await lastUsedAtOf(env, userId, chapterId) : null;
  return { connected: approvalCount > 0, approvalCount, lastUsedAt };
}

/**
 * What the consent screen (`/authorize` in the web app) asks: what a request to connect is, and
 * then the member's answer to it. Mounted at `/api/c/:chapter/connector`, so every route here is
 * asked by a signed-in member of that chapter and by nobody else, and an approval is for that one
 * member in that one chapter.
 *
 * Approving is the member's own act: the answer is taken from a page of the app only, with a
 * handle that works once, for ten minutes, in the browser the screen was opened in.
 */
export const consent = new Hono<InChapter>()
  .use(servedIn('local', 'preview', 'production'))
  .get('/consent', async (c) => {
    const { origin, search } = new URL(c.req.url);
    const oauth = connectorHelpers(c.env, origin);
    // The request as the client sent the browser with it, at the address the client was told.
    const asked = new Request(`${origin}/authorize${search}`);
    const request = await oauth
      .parseAuthRequest(asked)
      .then(withCodeChallenge)
      .then(withScopes)
      .catch(unusable);
    if (request instanceof AuthorizationError) {
      // Where the client and its address are known to be right, the client is told. Otherwise
      // the browser is sent nowhere: the screen says that the request cannot be used.
      const { redirectTo, redirectUri } = request;
      const tellsTheClient = redirectTo && redirectUri && mayBeSentAccess(redirectUri);
      return tellsTheClient ? c.json<Consent>({ continueAt: redirectTo }) : c.body(null, 400);
    }
    const client = await oauth.describeConsent(request);
    if (!mayBeSentAccess(client.redirectUri)) return c.body(null, 400);
    const member = await chapterStore(c.env, c.var.chapter).memberOf(c.var.userId);
    if (!member) return c.notFound();
    const verdict = await takeRateLimit(c.env, [
      await rateLimitBucket(
        'conn:consent:open',
        `${c.var.chapter.id}:${c.var.userId}`,
        rateLimitRules.connectorConsentMember,
      ),
    ]);
    if (!verdict.allowed) return tooManyRequestsResponse(verdict.retryAfterSeconds);
    const { handle, headers } = await oauth.beginConsent(request);
    await shownTo(c, handle).keep();
    keepCookies(c, headers);
    const { slug, name } = c.var.chapter;
    return c.json<Consent>({
      // What the screen is told of the client is what was checked: where its access goes and which
      // supported scopes were asked for. Nothing the client says of itself when it registers is in
      // this answer, its name least of all: anybody can register one, and nobody checks it.
      client: {
        // Called Claude's only if it is Claude's own address, exactly. Nothing else gets this far
        // but the member's own device (`mayBeSentAccess`, above).
        sendsTo: client.redirectUri === claudeCallback ? 'claude' : 'this-device',
      },
      chapter: { slug, name },
      member,
      scopes: request.scope as ConnectorScope[],
      handle,
    });
  })
  .post('/consent', async (c) => {
    const decision = consentDecisionSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!decision.success) return c.body(null, 400);
    const verdict = await takeRateLimit(c.env, [
      await rateLimitBucket(
        'conn:consent:member',
        `${c.var.chapter.id}:${c.var.userId}`,
        rateLimitRules.connectorConsentMember,
      ),
    ]);
    if (!verdict.allowed) return tooManyRequestsResponse(verdict.retryAfterSeconds);
    const { handle, allow } = decision.data;
    if (!(await shownTo(c, handle).isAnswering())) return c.body(null, 400);
    // The chapter's store has the last word on who is a member there: a member a lead paused or
    // removed a moment ago approves nothing, whatever the directory still says.
    const member = await chapterStore(c.env, c.var.chapter).memberOf(c.var.userId);
    if (!member) return c.notFound();
    const oauth = connectorHelpers(c.env, new URL(c.req.url).origin);
    if (!allow) {
      const refused = await oauth.denyConsent(c.req.raw, handle).catch(unusable);
      if (refused instanceof AuthorizationError) return c.body(null, 400);
      keepCookies(c, refused.headers);
      return c.json<ConsentAnswer>({ continueAt: refused.redirectTo });
    }
    const approved = await oauth.approveConsent(c.req.raw, handle).catch(unusable);
    if (approved instanceof AuthorizationError) return c.body(null, 400);
    // An in-flight pre-multi-scope transaction with empty scope stays fail-closed at ['identity'].
    const grantedScopes: ConnectorScope[] =
      approved.request.scope.length === 0
        ? ['identity']
        : (normalizeConnectorScopes(approved.request.scope) ?? []);
    if (grantedScopes.length === 0) return c.body(null, 400);
    keepCookies(c, approved.headers);
    const previouslyRevoked = await revokedAtOf(c.env, c.var.userId, c.var.chapter.id);
    const approvedAt = Math.max(clock.now().getTime(), (previouslyRevoked ?? 0) + 1);
    const approval: Approval = {
      userId: c.var.userId,
      chapterId: c.var.chapter.id,
      approvedAt,
      scopes: grantedScopes,
    };
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: approval.userId,
      // Readable beside the approval, to find it by when it is listed or withdrawn. Ids and time only.
      metadata: { chapterId: approval.chapterId, approvedAt },
      scope: grantedScopes,
      props: approval,
    });
    return c.json<ConsentAnswer>({ continueAt: redirectTo });
  })
  // Reports whether the signed-in member has an active Claude connection in this chapter and when it last worked.
  .get('/approvals', async (c) => {
    const member = await chapterStore(c.env, c.var.chapter).profileOf(c.var.userId);
    if (!member) return c.notFound();
    const expected = c.req.header('X-Expected-Member');
    if (expected !== undefined && member.id !== expected) return c.body(null, 412);
    const { origin } = new URL(c.req.url);
    return c.json<ConnectorStatus>(
      await connectorStatusOf(c.env, origin, c.var.userId, c.var.chapter.id),
    );
  })
  // Withdraws what the member approved for this chapter: every client they let in is refused from
  // the next request on, for both active access tokens and refresh-token renewals.
  .delete('/approvals', async (c) => {
    const member = await chapterStore(c.env, c.var.chapter).profileOf(c.var.userId);
    if (!member) return c.notFound();
    const expected = c.req.header('X-Expected-Member');
    if (expected !== undefined && member.id !== expected) return c.body(null, 412);
    const { origin } = new URL(c.req.url);
    await endApprovals(c.env, origin, { userId: c.var.userId, chapterId: c.var.chapter.id });
    return c.body(null, 204);
  });
