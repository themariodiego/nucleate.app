import { randomUUID } from 'node:crypto';
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientInformationContext,
  type OAuthClientInformationMixed,
  type OAuthClientMetadata,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type OAuthTokens,
} from '@modelcontextprotocol/client';
import type { Page } from '@playwright/test';
import { appOrigin } from '../../scripts/lib/local-settings.mjs';

/**
 * Where the app sends the browser back to when the person has decided: an address of this machine,
 * as a client that runs on a person's own computer has. Nothing listens there. The test's browser
 * is handed a page of the client's own in its place (`atTheClient`).
 */
export const callback = 'http://127.0.0.1:8976/callback';

/** Where the hosted Claude apps take the browser back to: the one address of the web that may be sent a member's access. */
export const claudeCallback = 'https://claude.ai/api/mcp/auth_callback';

/** The connector of the app under test: the one address a person gives to their MCP client. */
export const connector = `${appOrigin()}/mcp`;

/**
 * What an MCP client keeps of its sign-in, in memory, as the SDK asks a client to keep it: its
 * registration with the authorization server, its tokens, and the two values that tie the
 * browser's return to the request it set out with.
 */
class Kept implements OAuthClientProvider {
  readonly redirectUrl: string;
  readonly clientMetadata: OAuthClientMetadata;
  /** Where the SDK sent the person to approve, each time it did. */
  readonly sentTo: URL[] = [];
  expectedState: string | undefined;
  #registrations = new Map<string, OAuthClientInformationMixed>();
  #tokens: OAuthTokens | undefined;
  #verifier: string | undefined;
  #discovery: OAuthDiscoveryState | undefined;

  constructor(name: string | undefined, redirectUri: string) {
    this.redirectUrl = redirectUri;
    this.clientMetadata = {
      ...(name !== undefined && { client_name: name }),
      redirect_uris: [redirectUri],
      application_type: 'native',
    };
  }

  clientInformation(context?: OAuthClientInformationContext) {
    return context ? this.#registrations.get(context.issuer) : undefined;
  }
  saveClientInformation(
    registration: OAuthClientInformationMixed,
    context?: OAuthClientInformationContext,
  ) {
    if (context) this.#registrations.set(context.issuer, registration);
  }
  tokens() {
    return this.#tokens;
  }
  saveTokens(tokens: OAuthTokens) {
    this.#tokens = tokens;
  }
  state() {
    this.expectedState = randomUUID();
    return this.expectedState;
  }
  saveDiscoveryState(state: OAuthDiscoveryState) {
    this.#discovery = state;
  }
  discoveryState() {
    return this.#discovery;
  }
  redirectToAuthorization(url: URL) {
    this.sentTo.push(url);
  }
  saveCodeVerifier(verifier: string) {
    this.#verifier = verifier;
  }
  codeVerifier() {
    if (!this.#verifier) throw new Error('The client set out without a code verifier.');
    return this.#verifier;
  }
  /** The server said that something the client holds is good no longer: the client lets go of it. */
  invalidateCredentials(what: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery') {
    if (what === 'all' || what === 'tokens') this.#tokens = undefined;
    if (what === 'all' || what === 'client') this.#registrations.clear();
    if (what === 'all' || what === 'verifier') this.#verifier = undefined;
    if (what === 'all' || what === 'discovery') this.#discovery = undefined;
  }
}

/**
 * A real MCP client, the SDK's own, as Claude is one. Given the connector's address and nothing
 * else, it finds the authorization server from the connector's refusal, registers itself there,
 * and asks the person to approve in a browser.
 *
 * `name` is what it calls itself when it registers, or nothing: a client need not give a name.
 * `era` is the protocol it speaks: `legacy` opens with the handshake of the 2025 revisions, and
 * `modern` sends each request whole, as the revision of 28 July 2026 has it.
 */
export function connectorClient(
  name: string | undefined,
  {
    era = 'legacy',
    redirectUri = callback,
  }: { era?: 'legacy' | 'modern'; redirectUri?: string } = {},
) {
  const kept = new Kept(name, redirectUri);
  const transport = () =>
    new StreamableHTTPClientTransport(new URL(connector), { authProvider: kept });
  const connect = async () => {
    const client = new Client(
      { name: name ?? 'A client without a name', version: '1.0.0' },
      era === 'modern' ? { versionNegotiation: { mode: 'auto' } } : {},
    );
    await client.connect(transport());
    return client;
  };
  return {
    /** The access token the client holds, as it would send it. Undefined before an approval. */
    accessToken: () => kept.tokens()?.access_token,
    /** Connects with the access the client holds. Rejects with `UnauthorizedError` when it has none that the connector takes. */
    connect,
    /** Tries to connect without access, and answers with where the person is sent to approve. */
    async askToConnect(): Promise<URL> {
      const sentBefore = kept.sentTo.length;
      await connect().then(
        () => {
          throw new Error('The connector let in a client that nobody approved.');
        },
        (error: unknown) => {
          if (!(error instanceof UnauthorizedError)) throw error;
        },
      );
      const sentTo = kept.sentTo[sentBefore];
      if (!sentTo) throw new Error('The client was refused without being told where to ask.');
      return sentTo;
    },
    /** Takes what the browser came back with: the code, which it trades for its tokens. */
    async takeAnswer(cameBackTo: string): Promise<void> {
      const answer = new URL(cameBackTo).searchParams;
      if (answer.get('state') !== kept.expectedState) {
        throw new Error('The browser came back with a state the client did not set out with.');
      }
      await transport().finishAuth(answer);
    },
  };
}

/**
 * The client's own page, as a recording shows it: in the type of an evidence page, which a viewer
 * can read on a phone. It says what the app sent the browser back with, and never a code itself.
 */
function pageOfTheClient(cameBackTo: string): string {
  const sent = new URL(cameBackTo).searchParams;
  const error = sent.get('error');
  const said = error ? `error=${error}` : [...sent.keys()].join(', ');
  return `<!doctype html><title>Back at the client</title>
    <body style="margin: 184px 32px; background: #F9FAFC; font: 44px/1.2 Arial, Helvetica, sans-serif">
    <p>Back at the client, on this machine.</p><p>The app sent along: ${said}</p>`;
}

/**
 * Stands in for the client's own page: the address the app sends the browser back to. Answers with
 * the address the browser arrived at, which carries what the app said.
 */
export async function atTheClient(page: Page, decide: () => Promise<void>): Promise<string> {
  await page.route(`${callback}*`, (route) =>
    route.fulfill({ contentType: 'text/html', body: pageOfTheClient(route.request().url()) }),
  );
  await decide();
  await page.waitForURL((url) => url.href.startsWith(callback));
  return page.url();
}
