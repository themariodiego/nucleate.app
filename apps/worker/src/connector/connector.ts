import {
  insufficientScope,
  OAuthAuthorizationServer,
  OAuthError,
  OAuthResourceServer,
} from '@cloudflare/workers-oauth-provider';
import {
  createMcpHandler,
  localhostAllowedOrigins,
  originValidationResponse,
} from '@modelcontextprotocol/server';
import {
  connectorScopes,
  isAppName,
  longestAppName,
  plainPunctuation,
  type ConnectorScope,
} from '@nucleate/shared';
import { Hono } from 'hono';
import {
  mcpTooManyRequestsResponse,
  oauthTooManyRequestsResponse,
  rateLimitBucket,
  rateLimitRules,
  takeIpRateLimit,
  takeRateLimit,
} from '../auth/rate-limit';
import { chapterStore } from '../chapter/doors';
import { reportOf } from '../report';
import { chaptersOf } from '../directory/memberships';
import { servedIn } from '../environment';
import { connectorRecords, recordLastUsed, revokedAtOf } from './records';
import { connectorServer } from './tools';

/**
 * What a member's approval is for: one member, in one chapter, with the instant it was approved
 * so a later disconnect invalidates every earlier token and refresh exchange at once, and the
 * scopes the member consented to. Absent `scopes` (legacy pre-Epic-11 approvals) defaults strictly
 * to `['identity']` and never implicitly grants chapter read or task write access. Ids only.
 */
export interface Approval {
  userId: string;
  chapterId: string;
  approvedAt?: number;
  scopes?: readonly ConnectorScope[];
}

/**
 * Computes the effective supported scopes for a token or grant. Legacy approvals without explicit
 * `approvalScopes` default strictly to `['identity']` so existing connections are never silently
 * upgraded without fresh consent.
 */
export function effectiveScopesOf(
  tokenScopes: readonly string[],
  approvalScopes?: readonly ConnectorScope[],
): ConnectorScope[] {
  const allowed = new Set<string>(approvalScopes ?? ['identity']);
  const granted = new Set<string>(tokenScopes);
  return connectorScopes.filter((entry) => allowed.has(entry) && granted.has(entry));
}

/** Whether a disconnect watermark in `connector_records` has already superseded this approval. */
async function isRevoked(env: Env, approval: Approval): Promise<boolean> {
  const revokedAt = await revokedAtOf(env, approval.userId, approval.chapterId);
  return revokedAt !== null && (approval.approvedAt ?? 0) <= revokedAt;
}

/** Where the hosted Claude apps take the browser back to (claude.com/docs/connectors/building/authentication). */
export const claudeCallback = 'https://claude.ai/api/mcp/auth_callback';
/** The names by which a browser reaches the device it runs on. */
const thisDevice = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Whether an address may be sent a member's access: Claude's own, exactly, or an app on the
 * member's own device, which is what Claude Code is. Nothing else can register, and nothing else
 * is shown a consent screen, so a member cannot be talked into sending access to another site.
 */
export function mayBeSentAccess(redirectUri: string): boolean {
  if (redirectUri === claudeCallback) return true;
  const address = URL.parse(redirectUri);
  return address?.protocol === 'http:' && thisDevice.includes(address.hostname);
}

/** Where a client registers itself. */
const registration = '/oauth/register';
/**
 * The most a registration may weigh, in bytes. What a client says of itself is some hundreds: the
 * SDK's own client sends under two hundred. Anybody can register, and the library by itself keeps
 * whatever weighs up to a megabyte.
 */
const heaviestRegistration = 4096;

/**
 * The request with its body read, or none when the body weighs more than `limit` bytes. It is
 * then read no further than that, whatever the request says of its own weight.
 */
async function readUpTo(limit: number, request: Request): Promise<Request | undefined> {
  if (!request.body) return request;
  if (Number(request.headers.get('Content-Length')) > limit) return undefined;
  const read: Uint8Array[] = [];
  let weight = 0;
  // A body arrives as bytes, a piece at a time, which the runtime's types leave open. Leaving the
  // loop lets go of the rest of it.
  for await (const piece of request.body as ReadableStream<unknown>) {
    if (!(piece instanceof Uint8Array)) return undefined;
    weight += piece.byteLength;
    if (weight > limit) return undefined;
    read.push(piece);
  }
  return new Request(request, { body: new Blob(read) });
}

/** The library is handed its records as the binding it asks for by name. */
const storeOf = (env: Env) => ({ OAUTH_KV: connectorRecords(env) });
type Store = ReturnType<typeof storeOf>;

/**
 * The connector at the address the app is asked at: the authorization server, which gives out
 * tokens, and the MCP server at `/mcp`, which takes them.
 *
 * Both are named by the origin of the request. On Cloudflare a request reaches this Worker only at
 * an address that is routed to it, so the origin is the app's own; a token is bound to the `/mcp`
 * of the origin it was approved at and is good nowhere else.
 */
function connectorAt(env: Env, origin: string, exchanging?: (approval: Approval) => void) {
  const resource = `${origin}/mcp`;
  const authorizationServer = new OAuthAuthorizationServer<Store>({
    issuer: origin,
    resources: [resource],
    scopesSupported: [...connectorScopes],
    clientRegistrationEndpoint: registration,
    // What is refused here is answered with `invalid_client_metadata`, which is the protocol's
    // word for a registration whose particulars are wrong, and nothing of it is kept.
    clientRegistrationCallback: ({ clientMetadata }) => {
      const { redirect_uris: asked } = clientMetadata;
      const addresses: unknown[] = Array.isArray(asked) ? asked : [];
      if (!addresses.every((one) => typeof one === 'string' && mayBeSentAccess(one))) {
        return { description: 'Access is sent to Claude or to an app on the member’s own device.' };
      }
      // No screen shows a client's name today, and the consent screen is told none. It is kept,
      // and so held to the rule in whichever language the client gives it: what is stored stays
      // fit for the day a screen shows names again.
      const names = Object.entries(clientMetadata).flatMap(([key, name]) =>
        /^client_name(#|$)/.test(key) ? [name] : [],
      );
      if (!names.every((name) => typeof name === 'string' && isAppName(name))) {
        return {
          description: `A client’s name has at most ${longestAppName} characters, holds a letter or a digit, and is made of letters with their marks, digits, plain spaces and these marks only: ${Array.from(plainPunctuation).join(' ')} and an apostrophe between two letters.`,
        };
      }
      return;
    },
    // The provider decrypts these props after verifying the client. Refuse any grant superseded by
    // a disconnect watermark so an in-flight refresh can never keep a revoked client alive, and
    // preserve exact granted scopes across refreshes without ever escalating legacy grants.
    tokenExchangeCallback: async ({ props, scope: grantScope, requestedScope }) => {
      const approval = props as Approval;
      if (await isRevoked(env, approval)) {
        throw new OAuthError('invalid_grant', { description: 'Access was disconnected.' });
      }
      const grantScopes = effectiveScopesOf(grantScope, approval.scopes);
      const tokenScopes = effectiveScopesOf(requestedScope, grantScopes);
      if (tokenScopes.length === 0) {
        throw new OAuthError('invalid_scope', {
          description: 'None of the requested scopes were granted.',
        });
      }
      const grantApproval: Approval = { ...approval, scopes: grantScopes };
      const tokenApproval: Approval = { ...approval, scopes: tokenScopes };
      exchanging?.(grantApproval);
      return {
        newProps: grantApproval,
        accessTokenProps: tokenApproval,
        accessTokenScope: tokenScopes,
      };
    },
    // Nothing of a refused request is written to a log: what it says can repeat what was sent.
    onError: () => undefined,
  });

  const mcp = new OAuthResourceServer<Env, Approval>({
    resourceMetadata: {
      resource,
      authorization_servers: [origin],
      resource_name: 'nucleate.app',
    },
    requiredScopes: [...connectorScopes],
    // A token is good while its approval stands, has not been superseded by a disconnect
    // watermark, and its member is still in the chapter: all checked for every request, so a
    // disconnect or removal stops it at once.
    validateToken: (currentEnv) => async (asked, token) => {
      const valid = await authorizationServer.validateToken<Approval>(
        asked,
        token,
        storeOf(currentEnv),
      );
      if (!valid) return null;
      if (await isRevoked(currentEnv, valid.props)) return null;
      const mine = await chaptersOf(currentEnv, valid.props.userId);
      if (!mine.some(({ id }) => id === valid.props.chapterId)) return null;
      const scopes = effectiveScopesOf(valid.scope, valid.props.scopes);
      return { ...valid, scope: scopes, props: { ...valid.props, scopes } };
    },
    handler: {
      async fetch(request, currentEnv, ctx) {
        // The protocol asks a server to refuse a browser page that is not one it knows. The
        // connector's callers are no pages: Claude's servers, and apps on a member's own device.
        const strangerPage = originValidationResponse(request, [
          new URL(origin).hostname,
          new URL(claudeCallback).hostname,
          ...localhostAllowedOrigins(),
        ]);
        if (strangerPage) return strangerPage;
        const scopes = effectiveScopesOf(ctx.auth.scope, ctx.props.scopes);
        if (scopes.length === 0) return insufficientScope(ctx.auth, [...connectorScopes]);
        const memberVerdict = await takeRateLimit(currentEnv, [
          await rateLimitBucket(
            'conn:mcp:member',
            `${ctx.props.chapterId}:${ctx.props.userId}`,
            rateLimitRules.connectorMcpMember,
          ),
        ]);
        if (!memberVerdict.allowed) {
          return mcpTooManyRequestsResponse(memberVerdict.retryAfterSeconds);
        }
        const response = await createMcpHandler(() =>
          connectorServer(currentEnv, origin, { ...ctx.props, scopes }),
        ).fetch(request);
        if (response.ok && !(await isRevoked(currentEnv, ctx.props))) {
          await recordLastUsed(currentEnv, ctx.props.userId, ctx.props.chapterId).catch(
            (error: unknown) => {
              console.error(reportOf(error, 'recording connector last-used time'));
            },
          );
        }
        return response;
      },
    },
  });

  return { authorizationServer, mcp };
}

/** The library's own helpers, for the app's consent routes: what a request is, and the member's answer to it. */
export const connectorHelpers = (env: Env, origin: string) =>
  connectorAt(env, origin).authorizationServer.getOAuthApi(storeOf(env));

/** The chapter still checks active membership in the transaction that records the step. */
async function recordConnection(env: Env, { userId, chapterId }: Approval) {
  const chapter = (await chaptersOf(env, userId)).find(({ id }) => id === chapterId);
  if (chapter) await chapterStore(env, chapter).connected(userId);
}

/** The addresses the connector answers at, beside its consent routes in the API. */
export const connectorAddresses = ['/mcp', '/oauth/*', '/.well-known/*'];

/**
 * The Claude connector (docs/ARCHITECTURE.md, section 8): a remote MCP server at `/mcp`, and the
 * OAuth endpoints a client finds it through and gets its tokens at. The consent screen is the
 * app's own, at `/authorize`, and asks `/api/c/:chapter/connector` (consent.ts).
 *
 * It answers where the app has a way to sign in: the local app, the preview, and production.
 * Anywhere else these addresses answer 404, as if they did not exist.
 */
export const connector = new Hono<{ Bindings: Env }>()
  .use(servedIn('local', 'preview', 'production'))
  .all('*', async (c) => {
    const { pathname, origin } = new URL(c.req.url);
    if (pathname === registration && c.req.method === 'POST') {
      const verdict = await takeIpRateLimit(
        c.req.raw,
        c.env,
        'conn:reg:ip',
        rateLimitRules.connectorRegisterIp,
      );
      if (!verdict.allowed) return oauthTooManyRequestsResponse(verdict.retryAfterSeconds);
    } else if (pathname === '/oauth/token' && c.req.method === 'POST') {
      const verdict = await takeIpRateLimit(
        c.req.raw,
        c.env,
        'conn:tok:ip',
        rateLimitRules.connectorTokenIp,
      );
      if (!verdict.allowed) return oauthTooManyRequestsResponse(verdict.retryAfterSeconds);
    } else if (pathname === '/mcp') {
      const verdict = await takeIpRateLimit(
        c.req.raw,
        c.env,
        'conn:mcp:ip',
        rateLimitRules.connectorMcpIp,
      );
      if (!verdict.allowed) return mcpTooManyRequestsResponse(verdict.retryAfterSeconds);
    }
    // A registration is weighed before the library reads any of it.
    const asked =
      pathname === registration ? await readUpTo(heaviestRegistration, c.req.raw) : c.req.raw;
    if (!asked) {
      const tooHeavy = `A registration weighs at most ${heaviestRegistration} bytes.`;
      return c.json({ error: 'invalid_request', error_description: tooHeavy }, 413);
    }
    let exchanging: Approval | undefined;
    const { authorizationServer, mcp } = connectorAt(c.env, origin, (approval) => {
      exchanging = approval;
    });
    // Hono types the context by the part of it that Hono uses. It is the runtime's own, whole.
    const context = c.executionCtx as ExecutionContext;
    // The MCP server answers at its own address, and says where its authorization server is.
    if (pathname === '/mcp' || pathname.startsWith('/.well-known/oauth-protected-resource'))
      return mcp.fetch(asked, c.env, context);
    const response = await authorizationServer.fetch(asked, storeOf(c.env), context);
    // Only issuance counts. The token response can leave immediately. A renewal or Home retries a missed mark.
    if (response.ok && exchanging) {
      context.waitUntil(
        recordConnection(c.env, exchanging).catch((error: unknown) => {
          console.error(reportOf(error, 'recording a connector onboarding step'));
        }),
      );
    }
    return response;
  });
