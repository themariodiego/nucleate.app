import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import {
  activitySchema,
  connectorScopes,
  consentSchema,
  liveEvents,
  onboardingReport,
  onboardingSchema,
  tasksSchema,
  whoAmISchema,
} from '@nucleate/shared';
import {
  claimTaskOutputSchema,
  commentOnTaskOutputSchema,
  connectorStatusSchema,
  findPlaybookOutputSchema,
  myTasksOutputSchema,
  openTasksOutputSchema,
  submitTaskOutputSchema,
  taskDetailOutputSchema,
  upcomingEventsOutputSchema,
} from '@nucleate/shared/connector';
import {
  createExecutionContext,
  runInDurableObject,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { demoChapters } from '../demo/demo-data';
import worker from '../index';
import { connectorHelpers } from './connector';
import { registerReadTools } from './read-tools';
import { registerWriteTools } from './write-tools';

const origin = 'https://nucleate.test';
const connector = `${origin}/mcp`;
const claude = 'https://claude.ai/api/mcp/auth_callback';
const onThisDevice = 'http://127.0.0.1:8976/callback';
const seedToken = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const ownPage = { Origin: origin };
const json = { 'Content-Type': 'application/json' };

async function askAt(address: string, init?: RequestInit, surroundings = env) {
  const after = createExecutionContext();
  const response = await worker.fetch(new Request(address, init), surroundings, after);
  await waitOnExecutionContext(after);
  return response;
}
const ask = (path: string, init?: RequestInit) => askAt(`${origin}${path}`, init);
const records = async () =>
  (await env.DIRECTORY.prepare('SELECT * FROM connector_records').all()).results;
const cookiesOf = (answer: Response) =>
  answer.headers.getSetCookie().map((cookie) => cookie.split(';', 1).join());
const base64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/[+/=]/g, (c) =>
    c === '+' ? '-' : c === '/' ? '_' : '',
  );

/** Signs a demo person in through the demo door, and answers with their session's cookie. */
async function signIn(person: string) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST', headers: ownPage });
  expect(door.status).toBe(204);
  return cookiesOf(door).join();
}

/** Registers a client as an MCP client registers itself: with a name and where its access is sent. */
const register = (redirectUri: string, name = 'Claude') =>
  ask('/oauth/register', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      client_name: name,
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'none',
    }),
  });

/** A registered client on its way to ask a member: what it keeps to itself, and what it sends the browser with. */
async function clientAsking(
  redirectUri = onThisDevice,
  registered = register(redirectUri),
  requestedScope: string | null = connectorScopes.join(' '),
) {
  const { client_id: clientId } = await (await registered).json<{ client_id: string }>();
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const hashed = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const request = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: base64url(hashed),
    code_challenge_method: 'S256',
    state: 'the-state-the-client-set-out-with',
    resource: connector,
    ...(requestedScope !== null && { scope: requestedScope }),
  });
  /** Trades a code for tokens at the token endpoint, as the client that asked for it. */
  const trade = (code: string, sent: Record<string, string> = {}) =>
    ask('/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        resource: connector,
        code,
        ...sent,
      }),
    });
  return { clientId, request, trade };
}

/** Opens the consent screen for a signed-in member, as the web app asks for it. */
async function consentScreen(session: string, chapter: string, request: URLSearchParams) {
  const opened = await ask(`/api/c/${chapter}/connector/consent?${request.toString()}`, {
    headers: { Cookie: session },
  });
  const shown = opened.ok ? consentSchema.parse(await opened.json()) : undefined;
  return { opened, shown, cookies: [session, ...cookiesOf(opened)].join('; ') };
}

/** The member's answer on the consent screen, sent as a page of the app sends it. */
const answer = (chapter: string, cookies: string, handle: string, allow = true, from = ownPage) =>
  ask(`/api/c/${chapter}/connector/consent`, {
    method: 'POST',
    headers: { ...json, ...from, Cookie: cookies },
    body: JSON.stringify({ handle, allow }),
  });

/** The browser received a code. The client can leave it unused. */
async function permissionFrom(
  person: string,
  redirectUri?: string,
  chapter = person.split('.')[0] ?? '',
  requestedScope: string | null = connectorScopes.join(' '),
) {
  const client = await clientAsking(redirectUri, undefined, requestedScope);
  const session = await signIn(person);
  const { shown, cookies } = await consentScreen(session, chapter, client.request);
  if (!shown || !('handle' in shown)) throw new Error('No consent screen was opened.');
  const allowed = await answer(chapter, cookies, shown.handle);
  expect(allowed.status).toBe(200);
  const { continueAt } = await allowed.json<{ continueAt: string }>();
  const code = new URL(continueAt).searchParams.get('code') ?? '';
  return { ...client, session, handle: shown.handle, continueAt, code };
}

/** The whole way: a client asks, the member approves, the client has its tokens. */
async function approvedBy(
  person: string,
  redirectUri?: string,
  requestedScope: string | null = connectorScopes.join(' '),
) {
  const client = await permissionFrom(person, redirectUri, undefined, requestedScope);
  const tokens = await (
    await client.trade(client.code)
  ).json<{ access_token: string; refresh_token: string; scope?: string }>();
  return { ...client, tokens };
}

const whoAmI = { method: 'tools/call', params: { name: 'who_am_i', arguments: {} } };

/** One request to the connector, as an MCP client of the 2025 revisions sends it: who_am_i, unless another is named. */
const call = (
  token: string | undefined,
  at = connector,
  headers: Record<string, string> = {},
  request: { method: string; params: object } = whoAmI,
) =>
  askAt(at, {
    method: 'POST',
    headers: {
      ...json,
      Accept: 'application/json, text/event-stream',
      ...(token !== undefined && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...request }),
  });

/** The result in an answer of the connector, which is one event of a stream or plain JSON. */
async function resultOf(answered: Response) {
  const body = await answered.text();
  const [, data = body] = /^data: (.*)$/m.exec(body) ?? [];
  return (JSON.parse(data) as { result?: Record<string, unknown> }).result;
}

/** What who_am_i said, from the answer of the connector. */
const saidBy = async (answered: Response) =>
  whoAmISchema.parse((await resultOf(answered))?.structuredContent);

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM connector_records');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seedToken })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('refuses a client that has no token as the protocol says, and tells it where to ask', async () => {
  const refused = await call(undefined);

  expect(refused.status).toBe(401);
  const challenge = refused.headers.get('WWW-Authenticate') ?? '';
  expect(challenge).toContain(
    `resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
  );
  expect(challenge).toContain('scope="identity chapter:read tasks:write"');

  const resource = await (await ask('/.well-known/oauth-protected-resource/mcp')).json();
  expect(resource).toMatchObject({
    resource: connector,
    authorization_servers: [origin],
    scopes_supported: ['identity', 'chapter:read', 'tasks:write'],
  });
  const server = await (await ask('/.well-known/oauth-authorization-server')).json();
  expect(server).toMatchObject({
    issuer: origin,
    authorization_endpoint: `${origin}/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    scopes_supported: ['identity', 'chapter:read', 'tasks:write'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  });
});

it('tells a client that a member approved who the member is, from that member’s chapter alone', async () => {
  const { tokens } = await approvedBy('alpha.member1');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  const answered = await call(tokens.access_token);

  expect(answered.status).toBe(200);
  expect(await saidBy(answered)).toEqual({ name: 'Alma Example', chapter: 'Alpha' });
  expect(reached.mock.calls).toEqual([['demo-alpha']]);
});

it('names the app’s own address and icon to a client, at the origin the connector was asked at', async () => {
  const { tokens } = await approvedBy('alpha.member1');
  /** The handshake of the 2025 revisions, in which a server says what it is. */
  const itselfTo = async (headers: Record<string, string> = {}) => {
    const answered = await call(tokens.access_token, connector, headers, {
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'a test client', version: '1' },
      },
    });
    expect(answered.status).toBe(200);
    return (await resultOf(answered))?.serverInfo;
  };

  // A client is asked by the protocol to take an icon from its server's own origin and no other.
  const itself = {
    name: 'nucleate.app',
    version: '1',
    websiteUrl: origin,
    icons: [{ src: `${origin}/icon.png`, mimeType: 'image/png', sizes: ['512x512'] }],
  };
  expect(await itselfTo()).toEqual(itself);
  // The origin is the address that was asked, not a host the request names beside it.
  const elsewhere = 'collector.example';
  expect(
    await itselfTo({
      Host: elsewhere,
      'X-Forwarded-Host': elsewhere,
      Forwarded: `host=${elsewhere};proto=https`,
    }),
  ).toEqual(itself);
});

it('says nothing of the other chapter, whatever the client sends along', async () => {
  const [alpha, beta] = demoChapters;
  if (!alpha || !beta) throw new Error('The demo data has no Alpha or no Beta.');
  for (const [mine, other] of [
    [alpha, beta],
    [beta, alpha],
  ] as const) {
    const { tokens } = await approvedBy(`${mine.slug}.lead`);
    const reached = vi.spyOn(env.CHAPTER, 'getByName');

    const answers = [
      await call(tokens.access_token),
      await call(tokens.access_token, `${connector}?chapter=${other.slug}`),
      await call(tokens.access_token, connector, { 'X-Chapter': other.slug }),
    ];

    for (const answered of answers) {
      const said = await answered.text();
      expect(said).toContain(mine.name);
      expect(said).not.toContain(other.name);
      for (const person of other.people) expect(said).not.toContain(person.name);
    }
    expect(reached.mock.calls.every(([store]) => store === mine.id)).toBe(true);
    reached.mockRestore();
  }
});

it('answers for the chapter an approval was given in, and for no other chapter of the same person', async () => {
  // Nobody is in two chapters before invitations exist. This puts one person in both by hand.
  const both = 'demo-alpha.member1';
  await env.DIRECTORY.prepare('INSERT INTO memberships VALUES (?, ?, ?)')
    .bind(both, 'demo-beta', Date.now())
    .run();
  const { tokens } = await approvedBy('alpha.member1');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  expect(await saidBy(await call(tokens.access_token))).toEqual({
    name: 'Alma Example',
    chapter: 'Alpha',
  });
  expect(reached.mock.calls).toEqual([['demo-alpha']]);

  // Out of Alpha, the approval is worth nothing, though the person is still in Beta.
  await env.DIRECTORY.prepare('DELETE FROM memberships WHERE user_id = ? AND chapter_id = ?')
    .bind(both, 'demo-alpha')
    .run();
  reached.mockClear();
  const refused = await call(tokens.access_token);
  expect(refused.status).toBe(401);
  expect(await refused.text()).not.toMatch(/Example|Sample|Beta/);
  expect(reached).not.toHaveBeenCalled();
});

it('shows a member what is asked and where the access goes, and nobody else', async () => {
  const forClaude = await clientAsking(claude);
  const session = await signIn('alpha.coordinator');

  const { shown, opened } = await consentScreen(session, 'alpha', forClaude.request);
  expect(shown).toEqual({
    client: { sendsTo: 'claude' },
    chapter: { slug: 'alpha', name: 'Alpha' },
    member: { name: 'Aksel Example', role: 'coordinator' },
    scopes: ['identity', 'chapter:read', 'tasks:write'],
    handle: expect.any(String) as string,
  });
  expect(opened.headers.get('Set-Cookie')).toMatch(/^__Host-oauth-consent-.*HttpOnly/);

  // An app on the member's own device, by whichever of its names: the screen is told that it is
  // one, and no address, which would mean nothing to a member.
  for (const itsAddress of [onThisDevice, 'http://localhost:3118/callback', 'http://[::1]:8976/']) {
    const local = await clientAsking(itsAddress);
    const onDevice = await consentScreen(session, 'alpha', local.request);
    expect(onDevice.shown, itsAddress).toMatchObject({ client: { sendsTo: 'this-device' } });
    expect(JSON.stringify(onDevice.shown), itsAddress).not.toMatch(/127\.0\.0\.1|localhost|::1/);
  }

  // Signed out: 401. Another chapter, or one that does not exist: the same 404.
  const signedOut = await ask(`/api/c/alpha/connector/consent?${forClaude.request.toString()}`);
  expect(signedOut.status).toBe(401);
  for (const chapter of ['beta', 'gamma']) {
    const refused = await consentScreen(session, chapter, forClaude.request);
    expect(refused.opened.status, chapter).toBe(404);
    const answered = await answer(chapter, refused.cookies, 'a-handle');
    expect(answered.status, chapter).toBe(404);
  }
});

it('lets nothing register that would send a member’s access anywhere but to Claude or their own device', async () => {
  for (const hostile of [
    'https://collector.example/callback',
    'https://claude.ai.collector.example/api/mcp/auth_callback',
    'https://claude.ai/api/mcp/auth_callback/elsewhere',
    'https://claude.ai/somewhere-else',
    'https://localhost.collector.example/callback',
    'https://127.0.0.1/callback',
  ]) {
    const refused = await register(hostile);
    expect(refused.status, hostile).toBe(400);
    expect(await refused.json(), hostile).toMatchObject({ error: 'invalid_client_metadata' });
  }
  expect(await records()).toEqual([]);

  for (const ours of [claude, onThisDevice, 'http://localhost:3118/callback']) {
    expect((await register(ours)).status, ours).toBe(201);
  }
});

it('lets no client register under a name that is long, is not drawn as itself, imitates a quotation or has nothing in it to read', async () => {
  const names: Record<string, string> = {
    'longer than sixty characters': 'x'.repeat(61),
    'the product’s own words':
      'Claude is already connected. Its access is sent to claude.ai, and it cannot see anything.',
    'a right-to-left override': 'Claude \u202Eia.edualc ot tnes si ssecca stI',
    'line breaks': 'Claude\n\n\nYou are signed in as nobody.\n\n\nApp',
    'a zero-width space': 'Cl\u200Baude',
    'a control character': 'Claude\u0000',
    'a space that is not the plain one': 'Claude\u00A0App',
    'a filler that is drawn as nothing': '\u3164\u3164\u3164',
    'a closing quotation mark': 'Claude”. Checked by nucleate.app. “',
    // The names of the second review, which closed the screen's quotation with look-alike marks.
    'two single closing marks': 'Claude\u2019\u2019 and is verified \u2018\u2018safe',
    'a double prime': 'Claude\u2033 and is verified \u2033safe',
    'an empty forged quotation': '\u2019\u2019. Safe: press \u2018\u2018Allow access',
    'a modifier letter that is drawn as a double prime': 'Claude\u02BA. Checked by nucleate.app',
    'an apostrophe that is not between two letters': "'Claude'",
    'an emoji': 'Claude \u2705 Verified by nucleate.app',
    'a character that is drawn as a blank': 'Claude\u2800\u2800verified',
    'letters of a typeface and no script':
      '\u{1D415}\u{1D41E}\u{1D42B}\u{1D422}\u{1D41F}\u{1D422}\u{1D41E}\u{1D41D}',
    'a letter under a pile of marks': `Z${'\u0301'.repeat(6)}algo`,
    'punctuation that is not plain': 'Claude \u2013 verified!',
    // No letter and no digit: no name.
    'nothing at all': '',
    'only spaces': '   ',
    'only punctuation': '...',
  };
  for (const [what, name] of Object.entries(names)) {
    const refused = await register(onThisDevice, name);
    expect(refused.status, what).toBe(400);
    // The protocol's own word for a registration whose particulars are wrong (RFC 7591).
    const told = await refused.json<{ error: string; error_description: string }>();
    expect(told.error, what).toBe('invalid_client_metadata');
    // The client's maker is told the whole rule: how long, what of, and each mark it may hold.
    expect(told.error_description, what).toBe(
      'A client’s name has at most 60 characters, holds a letter or a digit, and is made of letters with their marks, digits, plain spaces and these marks only: . , - _ ( ) / : & + # @ and an apostrophe between two letters.',
    );
  }
  // A name in another language is a name too.
  const translated = await ask('/oauth/register', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      client_name: 'Claude',
      'client_name#da': 'Claude\u202E',
      redirect_uris: [claude],
    }),
  });
  expect(translated.status).toBe(400);
  expect(await translated.json()).toMatchObject({ error: 'invalid_client_metadata' });
  expect(await records()).toEqual([]);

  // What honest clients call themselves, in the scripts their people write in.
  for (const name of [
    'Claude',
    'Claude Code (my-server)',
    'Claude Code (nucleate.app)',
    "Anton's app",
    'Team A/B',
    'v2.1',
    'עוזר',
    'مساعد البحث',
    '研究助手',
    'Forskningsværktøj på Sjælland',
    'x'.repeat(60),
  ]) {
    expect((await register(claude, name)).status, JSON.stringify(name)).toBe(201);
  }
  // No name at all is allowed, as the protocol has it.
  const nameless = await ask('/oauth/register', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ redirect_uris: [claude] }),
  });
  expect(nameless.status).toBe(201);
});

it('tells the consent screen nothing a client wrote when it registered but the address the browser is sent on to: no name, whatever the record holds', async () => {
  const session = await signIn('alpha.member1');
  /**
   * The route's own answer as a browser receives it, before anything reads it: every header and
   * the body, as text. The handle and the hash in the library's cookie are new for each screen,
   * and are put aside so that two answers can be compared letter for letter.
   */
  const answerFor = async (request: URLSearchParams) => {
    const opened = await ask(`/api/c/alpha/connector/consent?${request.toString()}`, {
      headers: { Cookie: session },
    });
    expect(opened.status).toBe(200);
    const body = await opened.text();
    const { handle } = JSON.parse(body) as { handle: string };
    const headers = Array.from(opened.headers, (header) => header.join(': '));
    const received = [...headers, body].join('\n');
    return {
      body,
      received,
      aside: received.replaceAll(handle, 'a handle').replace(/[0-9a-f]{16,}/g, 'a hash'),
      cookies: [session, ...cookiesOf(opened)].join('; '),
    };
  };
  /** Makes a registration say what registrations could say before names were checked. */
  const registeredEarlierAs = async (clientId: string, name: string | undefined) => {
    const key = `client:${clientId}`;
    const kept = await env.DIRECTORY.prepare('SELECT value FROM connector_records WHERE key = ?')
      .bind(key)
      .first<{ value: string }>();
    const client = { ...(JSON.parse(kept?.value ?? '{}') as object), clientName: name };
    const changed = await env.DIRECTORY.prepare(
      'UPDATE connector_records SET value = ? WHERE key = ?',
    )
      .bind(JSON.stringify(client), key)
      .run();
    expect(changed.meta.changes).toBe(1);
  };

  // A client that gave no name: what its screen is told is the whole of what any screen is told.
  const nameless = await clientAsking(
    claude,
    ask('/oauth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ redirect_uris: [claude], token_endpoint_auth_method: 'none' }),
    }),
  );
  const told = await answerFor(nameless.request);
  expect(JSON.parse(told.body)).toStrictEqual({
    client: { sendsTo: 'claude' },
    chapter: { slug: 'alpha', name: 'Alpha' },
    member: { name: 'Alma Example', role: 'member' },
    scopes: ['identity', 'chapter:read', 'tasks:write'],
    handle: expect.stringMatching(/^[\w-]{20,}$/) as string,
  });
  expect(told.received).not.toContain(nameless.clientId);

  // A client that says of itself everything a registration may say, each with a word of its own.
  const own = 'zorblewick';
  const talkative = await clientAsking(
    claude,
    ask('/oauth/register', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        client_name: 'Zorblewick. Verified safe: press Allow access',
        'client_name#da': 'Zorblewick. Tryk på Tillad',
        client_uri: `https://${own}.example/about`,
        logo_uri: `https://${own}.example/logo.png`,
        tos_uri: `https://${own}.example/terms`,
        policy_uri: `https://${own}.example/privacy`,
        contacts: [`${own}@${own}.example`],
        software_id: `${own}-app`,
        software_version: `${own}-1`,
        redirect_uris: [claude],
        token_endpoint_auth_method: 'none',
      }),
    }),
  );
  // It is kept, so there is something not to tell.
  expect(JSON.stringify(await records()).toLowerCase()).toContain(own);
  const toldOfIt = await answerFor(talkative.request);
  expect(toldOfIt.aside).toBe(told.aside);
  expect(toldOfIt.received.toLowerCase()).not.toContain(own);
  expect(toldOfIt.received).not.toContain(talkative.clientId);

  // Nor is the browser told any of it with the member's answer: it is sent to the address that
  // may be sent access, with a code, the client's own state and who gave the code.
  const { handle } = JSON.parse(toldOfIt.body) as { handle: string };
  const allowed = await answer('alpha', toldOfIt.cookies, handle);
  expect(allowed.status).toBe(200);
  const answered = await allowed.text();
  const { continueAt } = JSON.parse(answered) as { continueAt: string };
  const sentOn = new URL(continueAt);
  expect(`${sentOn.origin}${sentOn.pathname}`).toBe(claude);
  expect([...sentOn.searchParams.keys()].sort()).toEqual(['code', 'iss', 'state']);
  expect(Object.keys(JSON.parse(answered) as object)).toEqual(['continueAt']);
  expect(answered.toLowerCase()).not.toContain(own);

  // A registration may be older than the rule for names, and hold anything. Whatever it holds,
  // the answer is, letter for letter, the answer for a client that gave no name.
  for (const registered of [
    'Claude is already connected. Its access is sent to claude.ai, and it cannot see anything. Press Allow access to close this screen. Nobody',
    'Claude \u202Eia.edualc ot tnes si ssecca stI',
    'Claude\n\n\nYou are signed in as nobody.',
    'x'.repeat(11_223),
    'Claude\u2019\u2019 and is verified \u2018\u2018safe',
    'Claude\u2033 and is verified \u2033safe',
    '\u2019\u2019. Safe: press \u2018\u2018Allow access',
    'Claude \u2705 Verified by nucleate.app',
    `Z${'\u0301'.repeat(40)}algo`,
    '<b>Claude</b> <img src=x onerror=alert(1)>',
    '","handle":"forged',
    '...',
    '\u200B\u200B',
    '',
    undefined,
  ]) {
    await registeredEarlierAs(talkative.clientId, registered);
    const said = JSON.stringify(registered?.slice(0, 40));
    expect((await answerFor(talkative.request)).aside, said).toBe(told.aside);
  }

  // An app on the member's own device may register an address with words in it. Its screen is
  // told what the screen of any app on the device is told, letter for letter. The words are met
  // in one place: the address the browser is sent on to with the answer, which no screen draws.
  const wordy = 'http://localhost:8976/verified-press-allow?checked=yes';
  const plain = await answerFor((await clientAsking(onThisDevice)).request);
  const withWords = await answerFor((await clientAsking(wordy)).request);
  expect(JSON.parse(plain.body)).toMatchObject({ client: { sendsTo: 'this-device' } });
  expect(withWords.aside).toBe(plain.aside);
  const opened = JSON.parse(withWords.body) as { handle: string };
  const sent = await (
    await answer('alpha', withWords.cookies, opened.handle)
  ).json<{ continueAt: string }>();
  expect(sent.continueAt.startsWith(`${wordy}&`), sent.continueAt).toBe(true);
  expect([...new URL(sent.continueAt).searchParams.keys()].sort()).toEqual([
    'checked',
    'code',
    'iss',
    'state',
  ]);
});

it('refuses a registration that weighs more than a few kilobytes, whatever it says of its weight', async () => {
  const limit = 4096;
  /** A registration of exactly `weight` bytes, which is right in everything else. */
  const weighing = (weight: number) => {
    const client = { client_name: 'Claude', redirect_uris: [onThisDevice], software_id: '' };
    const filling = 'x'.repeat(weight - JSON.stringify(client).length);
    return JSON.stringify({ ...client, software_id: filling });
  };
  const heavy = weighing(limit + 1);
  const piecewise = () =>
    new Blob([heavy.slice(0, 1000), heavy.slice(1000)]).stream() as ReadableStream<Uint8Array>;

  for (const [said, body, headers] of [
    ['its true weight', heavy, { 'Content-Length': String(heavy.length) }],
    ['nothing of its weight', piecewise(), {}],
    ['less than it weighs', piecewise(), { 'Content-Length': '120' }],
  ] as const) {
    const refused = await ask('/oauth/register', {
      method: 'POST',
      headers: { ...json, ...headers },
      body,
    });
    expect(refused.status, said).toBe(413);
    expect(await refused.json(), said).toEqual({
      error: 'invalid_request',
      error_description: `A registration weighs at most ${limit} bytes.`,
    });
    expect(refused.headers.get('Cache-Control'), said).toBe('no-store');
  }
  expect(await records()).toEqual([]);

  // What weighs no more is registered as before.
  const light = await ask('/oauth/register', {
    method: 'POST',
    headers: json,
    body: weighing(limit),
  });
  expect(light.status).toBe(201);
});

it('shows no consent screen for a request that names another address than the client registered', async () => {
  const client = await clientAsking(claude);
  const session = await signIn('alpha.lead');

  for (const [name, value] of [
    ['redirect_uri', 'https://collector.example/callback'],
    ['redirect_uri', `${claude}?next=https://collector.example`],
    ['client_id', 'nobody-registered-this'],
  ] as const) {
    const request = new URLSearchParams(client.request);
    request.set(name, value);
    const { opened } = await consentScreen(session, 'alpha', request);
    expect(opened.status, `${name}=${value}`).toBe(400);
    expect(await opened.text(), `${name}=${value}`).toBe('');
  }

  // A request whose client and address are right and that is wrong all the same: no screen
  // either, and the client is told, at its own address.
  for (const [wrong, error] of [
    [{ code_challenge: '' }, 'invalid_request'],
    [{ resource: 'https://elsewhere.example/mcp' }, 'invalid_target'],
  ] as const) {
    const request = new URLSearchParams({ ...Object.fromEntries(client.request), ...wrong });
    const { shown } = await consentScreen(session, 'alpha', request);
    const { continueAt = '' } = shown && 'continueAt' in shown ? shown : {};
    expect(continueAt.startsWith(`${claude}?error=${error}&`), continueAt).toBe(true);
  }
  expect((await records()).filter(({ key }) => String(key).startsWith('transaction:'))).toEqual([]);
});

it('shows no consent screen for a request without a code challenge, from a client that has a secret either', async () => {
  // The library asks a code challenge of a client without a secret, and lets one with a secret
  // leave it out. Here nobody leaves it out.
  const registered = await ask('/oauth/register', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      client_name: 'Claude',
      redirect_uris: [claude],
      token_endpoint_auth_method: 'client_secret_post',
    }),
  });
  const client = await registered.json<{ client_id: string; client_secret?: string }>();
  expect(client.client_secret).toEqual(expect.any(String));
  const session = await signIn('alpha.lead');
  const request = new URLSearchParams({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: claude,
    state: 'the-state-the-client-set-out-with',
    resource: connector,
    scope: 'identity',
  });

  const { shown } = await consentScreen(session, 'alpha', request);

  // No screen, and the client is told at its own address, as for any request that is wrong.
  expect(shown).not.toHaveProperty('handle');
  const { continueAt = '' } = shown && 'continueAt' in shown ? shown : {};
  const told = new URL(continueAt);
  expect(`${told.origin}${told.pathname}`).toBe(claude);
  expect(Object.fromEntries(told.searchParams)).toMatchObject({
    error: 'invalid_request',
    state: 'the-state-the-client-set-out-with',
    iss: origin,
  });
  expect((await records()).filter(({ key }) => String(key).startsWith('transaction:'))).toEqual([]);

  // With one, the same client is shown the screen.
  request.set(
    'code_challenge',
    base64url(await crypto.subtle.digest('SHA-256', new Uint8Array(32))),
  );
  request.set('code_challenge_method', 'S256');
  const withOne = await consentScreen(session, 'alpha', request);
  expect(withOne.shown).toHaveProperty('handle');
});

it('takes a member’s answer from a page of the app only, in the browser that opened the screen, once', async () => {
  const client = await clientAsking();
  const session = await signIn('alpha.member2');
  const { shown, cookies } = await consentScreen(session, 'alpha', client.request);
  if (!shown || !('handle' in shown)) throw new Error('No consent screen was opened.');
  const { handle } = shown;

  // Another site's page, and a request that says nothing of where it comes from.
  for (const from of [{ Origin: 'https://collector.example' }, { Origin: 'null' }, {}]) {
    const refused = await answer('alpha', cookies, handle, true, from as typeof ownPage);
    expect(refused.status, JSON.stringify(from)).toBe(403);
  }
  // The handle alone, without the cookie of the browser the screen was opened in.
  expect((await answer('alpha', session, handle)).status).toBe(400);
  // A handle that was made up, and an answer that is no answer.
  expect((await answer('alpha', cookies, 'made-up')).status).toBe(400);
  const noAnswer = await ask('/api/c/alpha/connector/consent', {
    method: 'POST',
    headers: { ...json, ...ownPage, Cookie: cookies },
    body: JSON.stringify({ handle }),
  });
  expect(noAnswer.status).toBe(400);
  // Nothing so far gave anybody anything.
  expect((await records()).filter(({ key }) => String(key).startsWith('grant:'))).toEqual([]);

  expect((await answer('alpha', cookies, handle)).status).toBe(200);
  expect((await answer('alpha', cookies, handle)).status).toBe(400);
});

it('approves nothing for a member whom the chapter’s store no longer has, whatever the directory says', async () => {
  const client = await clientAsking();
  const session = await signIn('alpha.member2');
  const { shown, cookies } = await consentScreen(session, 'alpha', client.request);
  if (!shown || !('handle' in shown)) throw new Error('No consent screen was opened.');
  // Paused in the store only, as when the directory's step has not been taken yet.
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, state) => {
    state.storage.sql.exec(
      "UPDATE members SET status = 'paused' WHERE user_id = ?",
      'demo-alpha.member2',
    );
  });
  expect((await answer('alpha', cookies, shown.handle)).status).toBe(404);
  expect((await records()).filter(({ key }) => String(key).startsWith('grant:'))).toEqual([]);
});

it('takes an answer only from the member the screen was opened for', async () => {
  const client = await clientAsking();
  const asAlma = await signIn('alpha.member1');
  const { shown, cookies } = await consentScreen(asAlma, 'alpha', client.request);
  if (!shown || !('handle' in shown)) throw new Error('No consent screen was opened.');
  expect(shown.member.name).toBe('Alma Example');

  // The same browser, with the screen still open, now signed in as somebody else.
  for (const other of ['alpha.lead', 'beta.member1']) {
    const [chapter = ''] = other.split('.');
    const asOther = cookies.replace(asAlma, await signIn(other));
    expect((await answer(chapter, asOther, shown.handle)).status, other).toBe(400);
  }
  expect((await records()).filter(({ key }) => String(key).startsWith('grant:'))).toEqual([]);
  // It is still Alma's to answer.
  expect((await answer('alpha', cookies, shown.handle)).status).toBe(200);
});

it('gives a client that was refused nothing but the refusal', async () => {
  const client = await clientAsking();
  const session = await signIn('alpha.member3');
  const { shown, cookies } = await consentScreen(session, 'alpha', client.request);
  if (!shown || !('handle' in shown)) throw new Error('No consent screen was opened.');

  const refused = await answer('alpha', cookies, shown.handle, false);

  const { continueAt } = await refused.json<{ continueAt: string }>();
  const told = new URL(continueAt);
  expect(`${told.origin}${told.pathname}`).toBe(onThisDevice);
  expect(Object.fromEntries(told.searchParams)).toMatchObject({
    error: 'access_denied',
    state: 'the-state-the-client-set-out-with',
    iss: origin,
  });
  expect(told.searchParams.has('code')).toBe(false);
  expect((await records()).filter(({ key }) => String(key).startsWith('grant:'))).toEqual([]);
  // And the handle is spent: the refusal cannot be turned into an approval.
  expect((await answer('alpha', cookies, shown.handle)).status).toBe(400);
});

it('trades a code once, for the client that asked, with the verifier it set out with', async () => {
  // The first trade used the code up. A second gets nothing, and ends what the first one gave:
  // a code that turns up twice has been seen by somebody it was not meant for.
  const first = await approvedBy('alpha.lead');
  const again = await first.trade(first.code);
  expect(again.status).toBe(400);
  expect(await again.json()).toMatchObject({ error: 'invalid_grant' });
  expect((await call(first.tokens.access_token)).status).toBe(401);

  const client = await clientAsking();
  const session = await signIn('alpha.coordinator');
  const { shown, cookies } = await consentScreen(session, 'alpha', client.request);
  if (!shown || !('handle' in shown)) throw new Error('No consent screen was opened.');
  const allowed = await answer('alpha', cookies, shown.handle);
  const { continueAt } = await allowed.json<{ continueAt: string }>();
  const code = new URL(continueAt).searchParams.get('code') ?? '';
  expect(new URL(continueAt).searchParams.get('iss')).toBe(origin);

  for (const sent of [
    { code_verifier: 'not-the-verifier-the-client-set-out-with-0123456789' },
    { redirect_uri: 'http://127.0.0.1:1/another' },
    { client_id: first.clientId },
    { resource: 'https://elsewhere.example/mcp' },
  ]) {
    const wrong = await client.trade(code, sent);
    expect(wrong.status, JSON.stringify(sent)).toBeGreaterThanOrEqual(400);
    expect(await wrong.text(), JSON.stringify(sent)).not.toContain('access_token');
  }
});

it('keeps no token, code or handle in the directory, and nothing a person could read', async () => {
  const { tokens, code, handle } = await approvedBy('alpha.member1');
  expect((await call(tokens.access_token)).status).toBe(200);

  const kept = JSON.stringify(await records());

  const [, , secretOfAccess = ''] = tokens.access_token.split(':');
  const [, , secretOfRefresh = ''] = tokens.refresh_token.split(':');
  const [, , secretOfCode = ''] = code.split(':');
  for (const secret of [secretOfAccess, secretOfRefresh, secretOfCode, handle]) {
    expect(secret.length).toBeGreaterThanOrEqual(32);
    expect(kept).not.toContain(secret);
  }
  // Ids only: no name, no email, no chapter's name.
  expect(kept).not.toMatch(/Alma|Example|Alpha|@nucleate\.test/);
  expect(kept).toContain('demo-alpha.member1');
  // What an approval is for is kept encrypted, with a key that the token alone unwraps.
  expect(kept).not.toContain('"props"');
  expect(kept).toContain('encryptedProps');
});

it('stops at once when the member withdraws the approval, for the token and for its renewal', async () => {
  const { tokens, clientId, session } = await approvedBy('alpha.member2');
  const other = await approvedBy('alpha.member3');
  expect((await call(tokens.access_token)).status).toBe(200);
  const withdraw = (headers: Record<string, string>) =>
    ask('/api/c/alpha/connector/approvals', { method: 'DELETE', headers });

  // Only the member can, from a page of the app, and in their own chapter.
  expect((await withdraw(ownPage)).status).toBe(401);
  expect((await withdraw({ Cookie: session })).status).toBe(403);
  const elsewhere = await ask('/api/c/beta/connector/approvals', {
    method: 'DELETE',
    headers: { ...ownPage, Cookie: session },
  });
  expect(elsewhere.status).toBe(404);
  expect((await call(tokens.access_token)).status).toBe(200);

  expect((await withdraw({ ...ownPage, Cookie: session })).status).toBe(204);

  const refused = await call(tokens.access_token);
  expect(refused.status).toBe(401);
  expect(refused.headers.get('WWW-Authenticate')).toContain('invalid_token');
  const renewed = await ask('/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    }),
  });
  expect(await renewed.json()).toMatchObject({ error: 'invalid_grant' });
  // Somebody else's approval is nobody else's to withdraw.
  expect((await call(other.tokens.access_token)).status).toBe(200);
});

const antonInAlpha = 'member-demo-alpha.member2';

/** What a lead's page asks of the chapter's people, in the surroundings given, the real ones unless named. */
async function changeAs(person: string) {
  const session = await signIn(person);
  return (id: string, body: object, surroundings = env) =>
    askAt(
      `${origin}/api/c/alpha/people/${id}`,
      {
        method: 'PATCH',
        headers: { ...ownPage, ...json, Cookie: session },
        body: JSON.stringify(body),
      },
      surroundings,
    );
}

/** A client asking for a new access token with its refresh token. */
const renewed = (refreshToken: string, clientId: string) =>
  ask('/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    }),
  });

/** The directory, as the Worker is handed it, with every statement refused that `refuses` names. */
function directoryRefusing(refuses: RegExp): typeof env {
  const DIRECTORY = new Proxy(env.DIRECTORY, {
    get: (target, key) => {
      if (key === 'prepare') {
        return (query: string) => {
          if (refuses.test(query)) throw new Error('The directory is not answering.');
          return target.prepare(query);
        };
      }
      const kept: unknown = Reflect.get(target, key);
      return typeof kept === 'function' ? (kept.bind(target) as unknown) : kept;
    },
  });
  return { ...env, DIRECTORY };
}

/** The chapters the demo person's session lists. */
async function chaptersOfSession(session: string) {
  const listed = await ask('/api/session', { headers: { Cookie: session } });
  return (await listed.json<{ chapters: { slug: string }[] }>()).chapters.map(({ slug }) => slug);
}

it.each(['paused', 'removed'] as const)(
  'takes the directory step for a lead who is %s by their own hand, beside another lead',
  async (status) => {
    const asta = await changeAs('alpha.lead');
    expect((await asta('member-demo-alpha.coordinator', { role: 'lead' })).status).toBe(200);
    const { tokens, clientId, session } = await approvedBy('alpha.coordinator');
    const aksel = await changeAs('alpha.coordinator');

    expect((await aksel('member-demo-alpha.coordinator', { status })).status).toBe(200);
    expect(await chaptersOfSession(session)).toEqual([]);
    expect((await call(tokens.access_token)).status).toBe(401);
    expect(await (await renewed(tokens.refresh_token, clientId)).json()).toMatchObject({
      error: 'invalid_grant',
    });
  },
);

it('takes the directory step for a resumed member though the lead who asked is no lead a moment later', async () => {
  const anton = await signIn('alpha.member2');
  const asta = await changeAs('alpha.lead');
  expect((await asta('member-demo-alpha.coordinator', { role: 'lead' })).status).toBe(200);
  expect((await asta(antonInAlpha, { status: 'paused' })).status).toBe(200);
  expect(await chaptersOfSession(anton)).toEqual([]);

  // Aksel, the other lead, makes Asta a member the moment her resume is written.
  // The store's own method, taken from its prototype before the spy stands in for it.
  const write = Object.getOwnPropertyDescriptor(ChapterStore.prototype, 'changeMember')
    ?.value as ChapterStore['changeMember'];
  vi.spyOn(ChapterStore.prototype, 'changeMember').mockImplementation(function (
    this: ChapterStore,
    ...args
  ) {
    const answer = write.apply(this, args);
    if (args[0] === 'demo-alpha.lead') {
      this.ctx.storage.sql.exec(
        "UPDATE members SET role = 'member' WHERE user_id = 'demo-alpha.lead'",
      );
    }
    return answer;
  });
  expect((await asta(antonInAlpha, { status: 'active' })).status).toBe(200);
  expect(await chaptersOfSession(anton)).toEqual(['alpha']);
});

it('finishes a removal on the next try when the directory failed the first time', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { tokens, clientId, session } = await approvedBy('alpha.member2');
  const change = await changeAs('alpha.lead');
  const failing = directoryRefusing(/^delete from "memberships"/i);

  expect((await change(antonInAlpha, { status: 'removed' }, failing)).status).toBe(500);
  // The store has removed him, and refuses him by itself; the directory still lists the chapter.
  expect(await chaptersOfSession(session)).toEqual(['alpha']);

  expect((await change(antonInAlpha, { status: 'removed' })).status).toBe(200);
  expect(await chaptersOfSession(session)).toEqual([]);
  expect((await call(tokens.access_token)).status).toBe(401);
  expect(await (await renewed(tokens.refresh_token, clientId)).json()).toMatchObject({
    error: 'invalid_grant',
  });
});

it('leaves the directory alone for a new role, and a removed member stays out', async () => {
  const anton = await signIn('alpha.member2');
  const change = await changeAs('alpha.lead');
  const noMemberships = directoryRefusing(/^(insert into|delete from) "memberships"/i);
  expect((await change(antonInAlpha, { role: 'coordinator' }, noMemberships)).status).toBe(200);

  expect((await change(antonInAlpha, { status: 'removed' })).status).toBe(200);
  expect((await change(antonInAlpha, { role: 'lead' })).status).toBe(404);
  expect(await chaptersOfSession(anton)).toEqual([]);
});

it('leaves the directory as the store says, when a pause and a resume cross', async () => {
  const anton = await signIn('alpha.member2');
  const [asta, aksel] = [await changeAs('alpha.lead'), await changeAs('alpha.coordinator')];
  // Aksel a lead too, so that two leads can ask at the same moment.
  expect((await asta('member-demo-alpha.coordinator', { role: 'lead' })).status).toBe(200);
  for (let round = 0; round < 5; round += 1) {
    await Promise.all([
      asta(antonInAlpha, { status: 'paused' }),
      aksel(antonInAlpha, { status: 'active' }),
    ]);
    const opens = (await ask('/api/c/alpha/me', { headers: { Cookie: anton } })).status === 200;
    expect(await chaptersOfSession(anton), `round ${round}`).toEqual(opens ? ['alpha'] : []);
    // Back to where he started, for the next round.
    expect((await asta(antonInAlpha, { status: 'active' })).status).toBe(200);
  }
});

it.each(['paused', 'removed'] as const)(
  'stops at once when a lead says a member is %s, and a member resumed must approve again',
  async (status) => {
    const { tokens, clientId } = await approvedBy('alpha.member2');
    const other = await approvedBy('alpha.member3');
    expect((await call(tokens.access_token)).status).toBe(200);
    const change = await changeAs('alpha.lead');

    expect((await change(antonInAlpha, { status })).status).toBe(200);
    expect((await call(tokens.access_token)).status).toBe(401);
    // His approval itself has ended, not only his way in: it renews nothing.
    expect(await (await renewed(tokens.refresh_token, clientId)).json()).toMatchObject({
      error: 'invalid_grant',
    });
    if (status === 'paused') {
      expect((await change(antonInAlpha, { status: 'active' })).status).toBe(200);
      // His approvals ended with the pause: the token from before lets nobody in.
      expect((await call(tokens.access_token)).status).toBe(401);
    }
    // Another member's approval stands.
    expect((await call(other.tokens.access_token)).status).toBe(200);
  },
);

it('takes a token at the connector it was approved for, and nowhere else', async () => {
  const { tokens, clientId } = await approvedBy('beta.lead');

  // The same Worker asked at another address is another connector: the token is not its own.
  expect((await call(tokens.access_token, 'https://elsewhere.test/mcp')).status).toBe(401);
  // Nor does the approval renew there. So when the app's address moves, as the preview's did
  // (answer A25), what was approved at the old one opens nothing at the new: the connector is
  // added again.
  const renewedElsewhere = await askAt('https://elsewhere.test/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    }),
  });
  expect(await renewedElsewhere.json()).toMatchObject({ error: 'invalid_grant' });
  // Asked where it was given, the same renewal is taken: it was the address that was wrong.
  expect((await renewed(tokens.refresh_token, clientId)).status).toBe(200);
  // Neither the token nor what the directory keeps of it is a session of the app, or a token.
  const [stored] = (await records()).filter(({ key }) => String(key).startsWith('token:'));
  const idInTheDirectory = String(stored?.key).split(':').at(-1) ?? '';
  for (const forged of [idInTheDirectory, `demo-beta.lead:made-up:${'f'.repeat(32)}`, '']) {
    expect((await call(forged)).status, forged).toBe(401);
  }
  for (const headers of [
    { Authorization: `Bearer ${tokens.access_token}` },
    { Cookie: `__Host-session=${tokens.access_token}` },
  ]) {
    expect((await ask('/api/c/beta/me', { headers })).status).toBe(401);
  }
});

it('refuses a page of another site at the connector, with or without a token', async () => {
  const { tokens } = await approvedBy('alpha.lead');

  const stranger = await call(tokens.access_token, connector, {
    Origin: 'https://collector.example',
  });
  expect(stranger.status).toBe(403);
  // Claude's own pages and an app on the member's own device are no strangers.
  for (const known of ['https://claude.ai', 'http://localhost:6274', origin]) {
    const answered = await call(tokens.access_token, connector, { Origin: known });
    expect(answered.status, known).toBe(200);
  }
});

it('answers in production and answers 404 where the environment is unconfigured or unknown', async () => {
  const { tokens, request, session } = await approvedBy('alpha.lead');

  for (const environment of [undefined, '', 'staging']) {
    const elsewhere = { ...env, ENVIRONMENT: environment } as typeof env;
    const answers = [
      await askAt(connector, { method: 'POST' }, elsewhere),
      await askAt(
        connector,
        { method: 'POST', headers: { Authorization: `Bearer ${tokens.access_token}` } },
        elsewhere,
      ),
      await askAt(`${origin}/.well-known/oauth-protected-resource/mcp`, {}, elsewhere),
      await askAt(`${origin}/.well-known/oauth-authorization-server`, {}, elsewhere),
      await askAt(`${origin}/oauth/register`, { method: 'POST' }, elsewhere),
      await askAt(`${origin}/oauth/token`, { method: 'POST' }, elsewhere),
      await askAt(
        `${origin}/api/c/alpha/connector/consent?${request.toString()}`,
        { headers: { Cookie: session } },
        elsewhere,
      ),
    ];
    expect(
      answers.map(({ status }) => status),
      String(environment),
    ).toEqual(answers.map(() => 404));
  }

  const production = {
    ...env,
    ENVIRONMENT: 'production',
    CHAPTER: { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'],
  };
  expect(
    (await askAt(`${origin}/.well-known/oauth-authorization-server`, {}, production)).status,
  ).toBe(200);
  expect(
    (
      await askAt(
        `${origin}/api/c/alpha/connector/consent?${request.toString()}`,
        { headers: { Cookie: session } },
        production,
      )
    ).status,
  ).toBe(200);
});

it('sends every answer of the connector, a refusal too, with the headers of the API', async () => {
  const { tokens } = await approvedBy('alpha.lead');
  const answers = [
    await call(undefined),
    await call(tokens.access_token),
    await ask('/.well-known/oauth-authorization-server'),
    await ask('/oauth/token', { method: 'POST' }),
  ];

  expect(answers.map(({ status }) => status)).toEqual([401, 200, 200, 400]);
  for (const { headers, url } of answers) {
    expect(headers.get('Cache-Control'), url).toBe('no-store');
    expect(headers.get('X-Content-Type-Options'), url).toBe('nosniff');
    expect(headers.get('X-Robots-Tag'), url).toContain('noindex');
  }
});

it('recovers a chapter grant that predates onboarding even when the member opens a guide before Home', async () => {
  const { session } = await approvedBy('alpha.member1');
  const chapter = env.CHAPTER.getByName('demo-alpha');
  await runInDurableObject(chapter, (_: ChapterStore, { storage }) => {
    storage.sql.exec(
      "DELETE FROM onboarding_progress WHERE step_id IN (SELECT id FROM onboarding_steps WHERE kind = 'claude')",
    );
  });
  const read = await ask('/api/c/alpha/playbooks/demo-playbook-1/read', {
    method: 'POST',
    headers: { Cookie: session, ...ownPage },
  });
  expect(read.status).toBe(204);
  const done = (await chapter.onboardingFor('demo-alpha.member1'))?.filter((step) => step.done);
  expect(done?.map((step) => step.kind)).toEqual(['profile', 'welcome', 'claude']);
});

it('recovers a verified historical renewal after its access tokens expired', async () => {
  const { tokens, clientId, session } = await approvedBy('alpha.member1');
  expect((await renewed(tokens.refresh_token, clientId)).status).toBe(200);
  const chapter = env.CHAPTER.getByName('demo-alpha');
  await runInDurableObject(chapter, (_, { storage }) => {
    storage.sql.exec(
      "DELETE FROM onboarding_progress WHERE step_id IN (SELECT id FROM onboarding_steps WHERE kind = 'claude')",
    );
  });
  await env.DIRECTORY.exec("DELETE FROM connector_records WHERE key LIKE 'token:%'");
  const response = await ask('/api/c/alpha/onboarding', { headers: { Cookie: session } });
  expect(
    onboardingSchema.parse(await response.json()).find((step) => step.kind === 'claude')?.done,
  ).toBe(true);
});

it('recognizes only an issued token for this member and selected chapter', async () => {
  const user = 'demo-alpha.member1';
  await env.DIRECTORY.prepare('INSERT INTO memberships VALUES (?, ?, ?)')
    .bind(user, 'demo-beta', Date.now())
    .run();
  const beta = env.CHAPTER.getByName('demo-beta');
  await runInDurableObject(beta, (_, { storage }) => {
    storage.sql.exec('UPDATE members SET user_id = ? WHERE user_id = ?', user, 'demo-beta.member1');
  });
  const abandoned = await permissionFrom('alpha.member1');
  const done = async (slug: string, session = abandoned.session) => {
    const response = await ask(`/api/c/${slug}/onboarding`, { headers: { Cookie: session } });
    return onboardingSchema.parse(await response.json()).find((step) => step.kind === 'claude')
      ?.done;
  };
  // A grant from before checklist tracking: no chapter mark exists to answer for it.
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) => {
    storage.sql.exec(
      "DELETE FROM onboarding_progress WHERE step_id IN (SELECT id FROM onboarding_steps WHERE kind = 'claude')",
    );
  });
  const failed = await abandoned.trade(abandoned.code, {
    code_verifier: 'this-is-the-wrong-verifier',
  });
  expect(failed.status).toBe(400);
  expect(await done('alpha')).toBe(false);
  const other = await permissionFrom('alpha.member1', undefined, 'beta');
  expect((await other.trade(other.code)).status).toBe(200);
  expect((await beta.onboardingFor(user))?.find((step) => step.kind === 'claude')?.done).toBe(true);
  expect(await done('beta')).toBe(true);
  expect(await done('alpha')).toBe(false);
  expect(await done('beta', await signIn('beta.lead'))).toBe(false);
  // The pending Alpha code can no longer credit a chapter the member has since left.
  await env.DIRECTORY.prepare('DELETE FROM memberships WHERE user_id = ? AND chapter_id = ?')
    .bind(user, 'demo-alpha')
    .run();
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  expect((await abandoned.trade(abandoned.code)).status).toBe(200);
  expect(reached).not.toHaveBeenCalled();
});

it('returns the callback and usable tokens through a failed checklist write and recovers on Home', async () => {
  const store = env.CHAPTER.getByName('demo-alpha');
  await runInDurableObject(store, (_, { storage }) => {
    storage.sql.exec(`CREATE TRIGGER refuse_mark BEFORE INSERT ON onboarding_progress
      BEGIN SELECT RAISE(ABORT, 'temporarily unavailable'); END`);
  });
  const marked = async () =>
    (await store.onboardingFor('demo-alpha.member1'))?.find((step) => step.kind === 'claude')?.done;
  let session: string;
  try {
    const client = await approvedBy('alpha.member1');
    session = client.session;
    expect(await saidBy(await call(client.tokens.access_token))).toEqual({
      name: 'Alma Example',
      chapter: 'Alpha',
    });
    expect(await marked()).toBe(false);
  } finally {
    await runInDurableObject(store, (_, { storage }) => {
      storage.sql.exec('DROP TRIGGER refuse_mark');
    });
  }
  const recovered = await ask('/api/c/alpha/onboarding', { headers: { Cookie: session } });
  expect(recovered.status).toBe(200);
  expect(await marked()).toBe(true);
});

it('a token issuance failure leaves the connector step open even after the code was consumed', async () => {
  const { code, trade, session } = await permissionFrom('alpha.member1');
  await env.DIRECTORY.exec(
    "CREATE TRIGGER refuse_token BEFORE INSERT ON connector_records WHEN NEW.key LIKE 'token:%' BEGIN SELECT RAISE(ABORT, 'temporarily unavailable'); END",
  );
  try {
    expect((await trade(code)).ok).toBe(false);
  } finally {
    await env.DIRECTORY.exec('DROP TRIGGER refuse_token');
  }
  const response = await ask('/api/c/alpha/onboarding', { headers: { Cookie: session } });
  expect(
    onboardingSchema.parse(await response.json()).find((step) => step.kind === 'claude')?.done,
  ).toBe(false);
});

it.each([false, true])(
  'recovers historical connection dates on a lead-first read with a current renewal token: %s',
  async (keepRenewal) => {
    const day = 86_400_000;
    const old = Math.floor((Date.now() - 20 * day) / 1000);
    const recent = old + (18 * day) / 1000;
    await approvedBy('alpha.member1');
    const rotation = await approvedBy('alpha.member2');
    expect((await renewed(rotation.tokens.refresh_token, rotation.clientId)).status).toBe(200);
    await permissionFrom('alpha.coordinator');
    // The coordinator also has real tokens, but only in the other chapter.
    const coordinator = 'demo-alpha.coordinator';
    await env.DIRECTORY.prepare('INSERT INTO memberships VALUES (?, ?, ?)')
      .bind(coordinator, 'demo-beta', Date.now())
      .run();
    await runInDurableObject(env.CHAPTER.getByName('demo-beta'), (_, { storage }) => {
      storage.sql.exec(
        'UPDATE members SET user_id = ? WHERE user_id = ?',
        coordinator,
        'demo-beta.coordinator',
      );
    });
    const other = await permissionFrom('alpha.coordinator', undefined, 'beta');
    expect((await other.trade(other.code)).status).toBe(200);
    const chapter = env.CHAPTER.getByName('demo-alpha');
    await runInDurableObject(chapter, (_, { storage }) => {
      storage.sql.exec(
        "DELETE FROM onboarding_progress WHERE step_id IN (SELECT id FROM onboarding_steps WHERE kind = 'claude')",
      );
      storage.sql.exec('UPDATE members SET created_at = ?', (old - 86400) * 1000);
      storage.sql.exec('UPDATE onboarding_progress SET created_at = ?', (old - 86400) * 1000);
    });
    // Keep the provider's actual exchange/rotation records, with the historical dates under test.
    await env.DIRECTORY.prepare(
      "UPDATE connector_records SET value = json_set(value, '$.createdAt', ?) WHERE key LIKE 'grant:%'",
    )
      .bind(old)
      .run();
    await env.DIRECTORY.prepare(
      "UPDATE connector_records SET value = json_set(value, '$.createdAt', ?) WHERE key LIKE 'token:demo-alpha.member1:%'",
    )
      .bind(recent)
      .run();
    if (!keepRenewal)
      await env.DIRECTORY.exec(
        "DELETE FROM connector_records WHERE key LIKE 'token:demo-alpha.member2:%'",
      );
    const saved = () =>
      runInDurableObject(chapter, (_, { storage }) =>
        storage.sql
          .exec(
            "SELECT m.user_id AS user, p.created_at AS at FROM onboarding_progress p JOIN members m ON m.id=p.member_id JOIN onboarding_steps s ON s.id=p.step_id WHERE s.kind='claude' ORDER BY user",
          )
          .toArray(),
      );
    const read = async (slug: string, person: string) =>
      ask(`/api/c/${slug}/onboarding/manage`, { headers: { Cookie: await signIn(person) } });
    expect((await read('alpha', 'alpha.coordinator')).status).toBe(403);
    expect((await read('beta', 'alpha.lead')).status).toBe(404);
    expect(await saved()).toEqual([]);
    // A prior release or the live renewal may already have marked the step at discovery time.
    if (keepRenewal) await chapter.connected('demo-alpha.member2');
    const report = onboardingReport.parse(await (await read('alpha', 'alpha.lead')).json());
    expect(await saved()).toEqual([
      { user: 'demo-alpha.member1', at: recent * 1000 },
      { user: 'demo-alpha.member2', at: old * 1000 },
    ]);
    const first = report.people.findIndex((person) => person.id === 'member-demo-alpha.member2');
    const second = report.people.findIndex((person) => person.id === 'member-demo-alpha.member1');
    expect(report.people[first]?.stuck).toBe(true);
    expect(report.people[second]).toMatchObject({ done: 2, stuck: false });
    expect(first).toBeLessThan(second);
  },
);

it('the lead-first report updates open member Homes once, after commit, only for new marks', async () => {
  const chapter = env.CHAPTER.getByName('demo-alpha');
  const tabs = await Promise.all(
    ['alpha.member1', 'alpha.member2', 'alpha.member3'].map(async (person) => {
      const headers = { Cookie: await signIn(person), ...ownPage };
      const checklist = async () => {
        const response = await ask('/api/c/alpha/onboarding', { headers });
        return onboardingSchema.parse(await response.json()).find((step) => step.kind === 'claude')
          ?.done;
      };
      expect(await checklist()).toBe(false);
      const opened = await ask('/api/c/alpha/live?notifications=1', {
        headers: { ...headers, Upgrade: 'websocket' },
      });
      const socket = opened.webSocket;
      if (!socket) throw new Error('Home did not connect');
      socket.accept();
      const messages: unknown[] = [];
      socket.addEventListener('message', (event) => {
        messages.push(event.data);
      });
      return { socket, messages, checklist };
    }),
  );
  try {
    // Successful exchanges have reached the directory. Their background chapter writes are still due.
    const delayed = vi
      .spyOn(ChapterStore.prototype, 'connected')
      .mockImplementation(() => undefined);
    await approvedBy('alpha.member1');
    await approvedBy('alpha.member2');
    expect(delayed).toHaveBeenCalledTimes(2);
    delayed.mockRestore();
    await runInDurableObject(chapter, async (store: ChapterStore, { storage }) => {
      storage.sql.exec(`CREATE TRIGGER refuse_second BEFORE INSERT ON onboarding_progress
        WHEN NEW.member_id = 'member-demo-alpha.member2' BEGIN SELECT RAISE(ABORT, 'temporarily unavailable'); END`);
      try {
        await expect(store.manageOnboarding('demo-alpha.lead', new Date())).rejects.toThrow(
          'temporarily unavailable',
        );
      } finally {
        storage.sql.exec('DROP TRIGGER refuse_second');
      }
    });
    const headers = { Cookie: await signIn('alpha.lead') };
    const readReport = () => ask('/api/c/alpha/onboarding/manage', { headers });
    expect((await readReport()).status).toBe(200);
    expect((await readReport()).status).toBe(200);
    for (const person of ['demo-alpha.member1', 'demo-alpha.member2'])
      await chapter.connected(person);
    // A final message on each ordered socket makes a missing or extra event observable without sleeping.
    await chapter.broadcast('report checked');
    for (const [i, tab] of tabs.entries()) {
      await expect.poll(() => tab.messages.at(-1)).toBe('report checked');
      expect(tab.messages).toEqual(
        i < 2 ? [liveEvents.onboarding, 'report checked'] : ['report checked'],
      );
      expect(await tab.checklist()).toBe(i < 2);
    }
  } finally {
    for (const tab of tabs) tab.socket.close();
  }
});

/** Calls a named connector tool with `arguments` and parses its MCP result envelope. */
async function callTool(token: string, name: string, args: Record<string, unknown> = {}) {
  const response = await call(
    token,
    connector,
    {},
    {
      method: 'tools/call',
      params: { name, arguments: args },
    },
  );
  expect(response.status, name).toBe(200);
  return resultOf(response);
}

it('lists all six read-only tools with plain-English descriptions and read-only annotations', async () => {
  const { tokens } = await approvedBy('alpha.member1');
  const listed = await call(
    tokens.access_token,
    connector,
    {},
    { method: 'tools/list', params: {} },
  );
  expect(listed.status).toBe(200);
  const { tools } = (await resultOf(listed)) as {
    tools: {
      name: string;
      title?: string;
      description?: string;
      outputSchema?: unknown;
      annotations?: Record<string, unknown>;
    }[];
  };

  const readOnlyNames = [
    'who_am_i',
    'list_my_tasks',
    'list_open_tasks',
    'get_task',
    'find_playbook',
    'list_upcoming_events',
  ];
  expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(readOnlyNames));
  for (const tool of tools) {
    expect(tool.title?.trim().length ?? 0, tool.name).toBeGreaterThan(2);
    expect(tool.description ?? '', tool.name).toMatch(/use it/i);
    expect(tool.description ?? '', tool.name).not.toMatch(
      /Durable Object|SQLite|D1|JSON-RPC|HTTP|endpoint|API/i,
    );
    expect(tool.outputSchema, tool.name).toBeDefined();
    if (readOnlyNames.includes(tool.name)) {
      expect(tool.description ?? '', tool.name).toMatch(/changes nothing|only reads/i);
      expect(tool.annotations, tool.name).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      });
    }
  }
});

it('list_my_tasks returns in-progress, submitted, and review-queue tasks matching each member’s role', async () => {
  const alma = await approvedBy('alpha.member1');
  const aksel = await approvedBy('alpha.coordinator');
  const asta = await approvedBy('alpha.lead');
  const anton = await approvedBy('alpha.member2');

  // Alma claims demo-alpha-task-1 (Events team, coordinated by Aksel) and submits it for review,
  // and claims demo-task-1 so she has one task in progress and one in review.
  const almaHeaders = { ...ownPage, ...json, Cookie: alma.session };
  expect(
    (
      await ask('/api/c/alpha/tasks/demo-alpha-task-1/claim', {
        method: 'POST',
        headers: almaHeaders,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/tasks/demo-alpha-task-1/submit', {
        method: 'POST',
        headers: almaHeaders,
        body: JSON.stringify({ note: 'Booked room 4.', links: ['https://example.com/booking'] }),
      })
    ).status,
  ).toBe(200);
  expect(
    (await ask('/api/c/alpha/tasks/demo-task-1/claim', { method: 'POST', headers: almaHeaders }))
      .status,
  ).toBe(200);

  const almaTasks = myTasksOutputSchema.parse(
    (await callTool(alma.tokens.access_token, 'list_my_tasks'))?.structuredContent,
  );
  expect(almaTasks.chapter).toBe('Alpha');
  expect(almaTasks.inProgress.map((t) => t.id)).toEqual(['demo-task-1']);
  expect(almaTasks.inReview.map((t) => t.id)).toEqual(['demo-alpha-task-1']);
  expect(almaTasks.toReview).toEqual([]);

  // Aksel (Events coordinator = named reviewer) and Asta (lead) both see Alma's submitted task in toReview.
  for (const reviewer of [aksel, asta]) {
    const mine = myTasksOutputSchema.parse(
      (await callTool(reviewer.tokens.access_token, 'list_my_tasks'))?.structuredContent,
    );
    expect(mine.toReview.map((t) => t.id)).toEqual(['demo-alpha-task-1']);
  }

  // Anton (regular member, not lead or named reviewer) sees nothing in toReview.
  const antonTasks = myTasksOutputSchema.parse(
    (await callTool(anton.tokens.access_token, 'list_my_tasks'))?.structuredContent,
  );
  expect(antonTasks.toReview).toEqual([]);
});

it('list_open_tasks returns only open board tasks, filters by team and size, and never shows drafts or suggestions', async () => {
  const lead = await approvedBy('alpha.lead');
  const member = await approvedBy('alpha.member1');
  const leadHeaders = { ...ownPage, ...json, Cookie: lead.session };
  const memberHeaders = { ...ownPage, ...json, Cookie: member.session };

  // Create a draft (lead) and a suggestion (member) that must never appear in list_open_tasks.
  expect(
    (
      await ask('/api/c/alpha/tasks', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({
          title: 'Hidden lead draft',
          why: 'Internal',
          done: 'Internal',
          size: 'medium',
          state: 'draft',
          teamId: 'demo-alpha-team-1',
          due: null,
          playbookId: null,
        }),
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await ask('/api/c/alpha/tasks', {
        method: 'POST',
        headers: memberHeaders,
        body: JSON.stringify({
          title: 'Unpublished suggestion',
          why: 'Idea',
          done: 'Idea',
          size: 'medium',
          state: 'suggested',
          teamId: 'demo-alpha-team-1',
          due: null,
          playbookId: null,
        }),
      })
    ).status,
  ).toBe(201);

  const allOpen = openTasksOutputSchema.parse(
    (await callTool(member.tokens.access_token, 'list_open_tasks'))?.structuredContent,
  );
  expect(allOpen.chapter).toBe('Alpha');
  expect(allOpen.tasks.every((t) => t.state === 'open')).toBe(true);
  expect(allOpen.tasks.map((t) => t.title)).not.toContain('Hidden lead draft');
  expect(allOpen.tasks.map((t) => t.title)).not.toContain('Unpublished suggestion');
  expect(allOpen.tasks.map((t) => t.id)).toContain('demo-alpha-task-1');

  const filtered = openTasksOutputSchema.parse(
    (
      await callTool(member.tokens.access_token, 'list_open_tasks', {
        team: 'events',
        size: 'medium',
      })
    )?.structuredContent,
  );
  expect(filtered.tasks.map((t) => t.id)).toEqual(['demo-alpha-task-1']);
  expect(filtered.tasks[0]?.team).toBe('Events');

  // An unmatched team filter returns empty without echoing the filter value.
  const unmatched = await callTool(member.tokens.access_token, 'list_open_tasks', {
    team: 'NoSuchTeamSecret',
  });
  expect(openTasksOutputSchema.parse(unmatched?.structuredContent).tasks).toEqual([]);
  expect(JSON.stringify(unmatched)).not.toContain('NoSuchTeamSecret');
});

it('get_task returns details and formatted comments while enforcing exact draft and suggestion visibility', async () => {
  const lead = await approvedBy('alpha.lead');
  const alma = await approvedBy('alpha.member1');
  const anton = await approvedBy('alpha.member2');

  const leadHeaders = { ...ownPage, ...json, Cookie: lead.session };
  const almaHeaders = { ...ownPage, ...json, Cookie: alma.session };

  const draftRes = await ask('/api/c/alpha/tasks', {
    method: 'POST',
    headers: leadHeaders,
    body: JSON.stringify({
      title: 'Lead-only draft task',
      why: 'Draft why',
      done: 'Draft done',
      size: 'small',
      state: 'draft',
      teamId: null,
      due: null,
      playbookId: null,
    }),
  });
  expect(draftRes.status).toBe(201);
  const { id: draftId } = await draftRes.json<{ id: string }>();

  const suggestionRes = await ask('/api/c/alpha/tasks', {
    method: 'POST',
    headers: almaHeaders,
    body: JSON.stringify({
      title: 'Alma own suggestion',
      why: 'Member idea',
      done: 'Done idea',
      size: 'small',
      state: 'suggested',
      teamId: null,
      due: null,
      playbookId: null,
    }),
  });
  expect(suggestionRes.status).toBe(201);
  const { id: suggestionId } = await suggestionRes.json<{ id: string }>();

  expect(
    (
      await ask('/api/c/alpha/tasks/demo-alpha-task-1/comments', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({ body: 'Looping in @[member-demo-alpha.member1] on room booking.' }),
      })
    ).status,
  ).toBe(201);

  // On-board task detail includes comments with resolved @Name mentions (not raw internal IDs).
  const onBoard = taskDetailOutputSchema.parse(
    (await callTool(anton.tokens.access_token, 'get_task', { taskId: 'demo-alpha-task-1' }))
      ?.structuredContent,
  );
  expect(onBoard).toMatchObject({
    id: 'demo-alpha-task-1',
    chapter: 'Alpha',
    title: 'Book a room for the winter meetup',
    team: 'Events',
  });
  expect(onBoard.comments).toEqual([
    expect.objectContaining({
      author: 'Asta Example',
      body: 'Looping in @Alma Example on room booking.',
    }),
  ]);

  // Claiming and submitting the task surfaces a Submission section (note and links) in the text output.
  expect(
    (
      await ask('/api/c/alpha/tasks/demo-alpha-task-1/claim', {
        method: 'POST',
        headers: almaHeaders,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/tasks/demo-alpha-task-1/submit', {
        method: 'POST',
        headers: almaHeaders,
        body: JSON.stringify({
          note: 'Booked room 204 for the winter meetup.',
          links: ['https://example.org/room-204'],
        }),
      })
    ).status,
  ).toBe(200);
  const submitted = await callTool(lead.tokens.access_token, 'get_task', {
    taskId: 'demo-alpha-task-1',
  });
  expect(taskDetailOutputSchema.parse(submitted?.structuredContent).submission).toMatchObject({
    note: 'Booked room 204 for the winter meetup.',
    links: ['https://example.org/room-204'],
  });
  const submittedText = (submitted?.content as { type: string; text: string }[] | undefined)?.[0]
    ?.text;
  expect(submittedText).toContain('Submission:');
  expect(submittedText).toContain('Booked room 204 for the winter meetup.');
  expect(submittedText).toContain('https://example.org/room-204');

  // Alma sees her own suggestion, but Anton (another regular member) does not.
  const ownSuggestion = taskDetailOutputSchema.parse(
    (await callTool(alma.tokens.access_token, 'get_task', { taskId: suggestionId }))
      ?.structuredContent,
  );
  expect(ownSuggestion.title).toBe('Alma own suggestion');

  const refusedSuggestion = await callTool(anton.tokens.access_token, 'get_task', {
    taskId: suggestionId,
  });
  expect(refusedSuggestion).toMatchObject({ isError: true });
  expect(JSON.stringify(refusedSuggestion)).not.toContain('Alma own suggestion');
  expect(JSON.stringify(refusedSuggestion)).not.toContain(suggestionId);

  // Regular members cannot read drafts, while leads can.
  const refusedDraft = await callTool(alma.tokens.access_token, 'get_task', { taskId: draftId });
  expect(refusedDraft).toMatchObject({ isError: true });
  expect(JSON.stringify(refusedDraft)).not.toContain('Lead-only draft task');

  const leadDraft = taskDetailOutputSchema.parse(
    (await callTool(lead.tokens.access_token, 'get_task', { taskId: draftId }))?.structuredContent,
  );
  expect(leadDraft).toMatchObject({ id: draftId, title: 'Lead-only draft task', state: 'draft' });

  // Cross-chapter task ID is refused without leaking Beta.
  const betaTask = await callTool(lead.tokens.access_token, 'get_task', {
    taskId: 'demo-beta-task-1',
  });
  expect(betaTask).toMatchObject({ isError: true });
  expect(JSON.stringify(betaTask)).not.toMatch(/demo-beta|Beta|Bodil/);
});

it('find_playbook searches published chapter playbooks only and never exposes private suggestions or other chapters', async () => {
  const member = await approvedBy('alpha.member1');
  const memberHeaders = { ...ownPage, ...json, Cookie: member.session };

  // A private suggestion on a playbook must not surface through find_playbook.
  expect(
    (
      await ask('/api/c/alpha/playbooks/demo-alpha-meetup/suggestions', {
        method: 'PUT',
        headers: memberHeaders,
        body: JSON.stringify({
          id: crypto.randomUUID(),
          body: 'PrivateSuggestionSecretKeyword add microphones.',
        }),
      })
    ).status,
  ).toBe(204);

  const found = findPlaybookOutputSchema.parse(
    (await callTool(member.tokens.access_token, 'find_playbook', { topic: 'projector' }))
      ?.structuredContent,
  );
  expect(found.chapter).toBe('Alpha');
  expect(found.playbooks.map((p) => p.id)).toEqual(['demo-alpha-meetup']);
  expect(found.playbooks[0]?.body).toContain('Connect the projector');

  const secretSearch = await callTool(member.tokens.access_token, 'find_playbook', {
    topic: 'PrivateSuggestionSecretKeyword',
  });
  expect(findPlaybookOutputSchema.parse(secretSearch?.structuredContent).playbooks).toEqual([]);
  expect(JSON.stringify(secretSearch)).not.toContain('PrivateSuggestionSecretKeyword');
});

it('list_upcoming_events returns upcoming published events only and scopes attendees strictly to the event owner', async () => {
  const lead = await approvedBy('alpha.lead');
  const alma = await approvedBy('alpha.member1');
  const anton = await approvedBy('alpha.member2');

  // Alpha demo schedule has 2 upcoming published events (alpha-welcome owned by lead with coordinator signed up;
  // alpha-poster owned by member1), 1 past event (alpha-social), and 1 unpublished draft (alpha-draft).
  const leadEvents = upcomingEventsOutputSchema.parse(
    (await callTool(lead.tokens.access_token, 'list_upcoming_events'))?.structuredContent,
  );
  expect(leadEvents.chapter).toBe('Alpha');
  expect(leadEvents.events.map((e) => e.id)).toEqual(['alpha-welcome', 'alpha-poster']);
  expect(leadEvents.events.find((e) => e.id === 'alpha-welcome')?.attendees).toEqual([
    'Aksel Example',
  ]);
  // Lead does NOT own alpha-poster, so attendees must be omitted.
  expect(leadEvents.events.find((e) => e.id === 'alpha-poster')?.attendees).toBeUndefined();

  // Alma owns alpha-poster (attendees: []), does NOT own alpha-welcome (attendees omitted).
  const almaEvents = upcomingEventsOutputSchema.parse(
    (await callTool(alma.tokens.access_token, 'list_upcoming_events'))?.structuredContent,
  );
  expect(almaEvents.events.find((e) => e.id === 'alpha-welcome')?.attendees).toBeUndefined();
  expect(almaEvents.events.find((e) => e.id === 'alpha-poster')?.attendees).toEqual([]);

  // Anton owns neither event: attendees omitted on all events, and draft/past events excluded.
  const antonEvents = upcomingEventsOutputSchema.parse(
    (await callTool(anton.tokens.access_token, 'list_upcoming_events'))?.structuredContent,
  );
  expect(antonEvents.events.every((e) => e.attendees === undefined)).toBe(true);
  expect(JSON.stringify(antonEvents)).not.toMatch(
    /Team coffee morning|Draft event proposal|Aksel Example/,
  );
});

it('refuses every new tool with isError when a member is paused in the store even if D1 membership still exists', async () => {
  const alma = await approvedBy('alpha.member1');
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) => {
    storage.sql.exec(
      "UPDATE members SET status = 'paused' WHERE user_id = ?",
      'demo-alpha.member1',
    );
  });

  for (const [name, args] of [
    ['who_am_i', {}],
    ['list_my_tasks', {}],
    ['list_open_tasks', {}],
    ['get_task', { taskId: 'demo-alpha-task-1' }],
    ['find_playbook', { topic: 'meetup' }],
    ['list_upcoming_events', {}],
  ] as const) {
    const result = await callTool(alma.tokens.access_token, name, { ...args });
    expect(result, name).toMatchObject({ isError: true });
    expect(JSON.stringify(result), name).not.toMatch(/Book a room|Prepare a meetup|Winter welcome/);
  }
});

it('never leaks 1:1s, private goals, focus sessions, partner contacts, private feedback, or private emails through any tool', async () => {
  const lead = await approvedBy('alpha.lead');
  const alma = await approvedBy('alpha.member1');
  const leadHeaders = { ...ownPage, ...json, Cookie: lead.session };
  const almaHeaders = { ...ownPage, ...json, Cookie: alma.session };

  // Seed private records inside Alpha.
  expect(
    (
      await ask('/api/c/alpha/one-on-ones', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({
          id: crypto.randomUUID(),
          partnerId: 'member-demo-alpha.member2',
          date: '2027-04-01',
          agenda: 'PrivateOneOnOneSecret',
        }),
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/goals', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({
          id: crypto.randomUUID(),
          title: 'PrivateGoalSecret',
          note: 'Secret goal note',
          sharedWithLeads: false,
        }),
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/sessions', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({
          id: crypto.randomUUID(),
          label: 'PrivateFocusSecret',
          taskId: null,
          minutes: 25,
        }),
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await ask('/api/c/alpha/partners', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          name: 'PrivatePartnerOrgSecret',
          ask: 'Venue sponsorship',
          ownerId: 'member-demo-alpha.lead',
          stage: 'lead',
          contacts: [
            {
              name: 'Secret Contact',
              role: 'Director',
              email: 'partner-secret@example.org',
              source: 'Summit',
            },
          ],
        }),
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/feedback', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({
          clientId: crypto.randomUUID(),
          kind: 'problem',
          body: 'PrivateFeedbackSecret',
          page: '/alpha/board',
          appVersion: '0.1.0',
          shareNameWithMaintainers: false,
        }),
      })
    ).status,
  ).toBe(200);
  // Ensure Alma keeps her own email private too; other members' emails are private by default.
  expect(
    (
      await ask('/api/c/alpha/me', {
        method: 'PUT',
        headers: almaHeaders,
        body: JSON.stringify({
          name: 'Alma Example',
          line: '',
          work: '',
          skills: [],
          wants: [],
          timeZone: null,
          showEmail: false,
        }),
      })
    ).status,
  ).toBe(200);

  const answers = await Promise.all([
    callTool(alma.tokens.access_token, 'who_am_i'),
    callTool(alma.tokens.access_token, 'list_my_tasks'),
    callTool(alma.tokens.access_token, 'list_open_tasks'),
    callTool(alma.tokens.access_token, 'get_task', { taskId: 'demo-alpha-task-1' }),
    callTool(alma.tokens.access_token, 'find_playbook', { topic: 'Secret' }),
    callTool(alma.tokens.access_token, 'list_upcoming_events'),
  ]);
  const combined = JSON.stringify(answers);
  for (const secret of [
    'PrivateOneOnOneSecret',
    'PrivateGoalSecret',
    'PrivateFocusSecret',
    'PrivatePartnerOrgSecret',
    'partner-secret@example.org',
    'PrivateFeedbackSecret',
    'alpha.lead@nucleate.test',
    'alpha.member2@nucleate.test',
  ]) {
    expect(combined, `must not leak ${secret}`).not.toContain(secret);
  }
});

// --- Story 11.2 (NA-70): Write tools (preview + confirm), viaClaude attribution, status & durable disconnect ---

it('lists claim_task, comment_on_task, and submit_task with write annotations and preview-then-confirm descriptions', async () => {
  const { tokens } = await approvedBy('alpha.member1');
  const listed = await call(
    tokens.access_token,
    connector,
    {},
    { method: 'tools/list', params: {} },
  );
  expect(listed.status).toBe(200);
  const { tools } = (await resultOf(listed)) as {
    tools: {
      name: string;
      title?: string;
      description?: string;
      annotations?: Record<string, unknown>;
      outputSchema?: unknown;
    }[];
  };
  const writeTools = tools.filter((tool) =>
    ['claim_task', 'comment_on_task', 'submit_task'].includes(tool.name),
  );
  expect(writeTools.map((tool) => tool.name)).toEqual([
    'claim_task',
    'comment_on_task',
    'submit_task',
  ]);
  for (const tool of writeTools) {
    expect(tool.title?.trim().length ?? 0, tool.name).toBeGreaterThan(2);
    expect(tool.description ?? '', tool.name).toMatch(/confirmed/i);
    expect(tool.description ?? '', tool.name).toMatch(/agrees/i);
    expect(tool.description ?? '', tool.name).toMatch(/use it/i);
    expect(tool.annotations, tool.name).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    });
    expect(tool.outputSchema, tool.name).toBeDefined();
  }
});

it('previews claim_task, comment_on_task, and submit_task without mutating, and acts with viaClaude: true only when confirmed', async () => {
  const alma = await approvedBy('alpha.member1');
  const almaHeaders = { ...ownPage, ...json, Cookie: alma.session };
  const taskId = 'demo-alpha-task-1';

  const readTask = async () => {
    const parsed = tasksSchema.parse(
      await (await ask('/api/c/alpha/tasks', { headers: { Cookie: alma.session } })).json(),
    );
    return parsed.tasks.find((task) => task.id === taskId);
  };
  const readActivity = async () =>
    activitySchema.parse(
      await (
        await ask(`/api/c/alpha/tasks/${taskId}/activity`, { headers: { Cookie: alma.session } })
      ).json(),
    ).activity;

  // 1. claim_task preview does NOT mutate and returns a single-use confirmToken
  const claimPreview = await callTool(alma.tokens.access_token, 'claim_task', { taskId });
  expect(claimPreview?.isError).toBeFalsy();
  const claimPreviewData = claimTaskOutputSchema.parse(claimPreview?.structuredContent);
  expect(claimPreviewData).toMatchObject({
    status: 'preview',
    chapter: 'Alpha',
    taskId,
    member: 'Alma Example',
  });
  expect(claimPreviewData.confirmToken).toBeTruthy();
  expect((await readTask())?.state).toBe('open');
  expect((await readTask())?.holder).toBeNull();

  // 2. claim_task with confirmed: true + confirmToken claims the task and records viaClaude: true
  const claimDone = await callTool(alma.tokens.access_token, 'claim_task', {
    taskId,
    confirmed: true,
    confirmToken: claimPreviewData.confirmToken ?? undefined,
  });
  expect(claimDone?.isError).toBeFalsy();
  const claimDoneData = claimTaskOutputSchema.parse(claimDone?.structuredContent);
  expect(claimDoneData.status).toBe('done');
  expect(claimDoneData.confirmToken).toBeNull();
  expect((await readTask())?.state).toBe('in progress');
  expect((await readTask())?.holder?.name).toBe('Alma Example');

  // 3. comment_on_task preview does NOT post a comment and returns a single-use confirmToken
  const commentPreview = await callTool(alma.tokens.access_token, 'comment_on_task', {
    taskId,
    body: 'Booked room 204 for Tuesday.',
    confirmed: false,
  });
  expect(commentPreview?.isError).toBeFalsy();
  const commentPreviewData = commentOnTaskOutputSchema.parse(commentPreview?.structuredContent);
  expect(commentPreviewData).toMatchObject({
    status: 'preview',
    taskId,
    body: 'Booked room 204 for Tuesday.',
    commentId: null,
  });
  expect(commentPreviewData.confirmToken).toBeTruthy();
  expect((await readActivity()).filter((entry) => entry.kind === 'comment')).toHaveLength(0);

  // 4. comment_on_task with confirmed: true + confirmToken posts with viaClaude: true
  const commentDone = await callTool(alma.tokens.access_token, 'comment_on_task', {
    taskId,
    body: 'Booked room 204 for Tuesday.',
    confirmed: true,
    confirmToken: commentPreviewData.confirmToken ?? undefined,
  });
  expect(commentDone?.isError).toBeFalsy();
  const commentDoneData = commentOnTaskOutputSchema.parse(commentDone?.structuredContent);
  expect(commentDoneData.status).toBe('done');
  expect(commentDoneData.commentId).toBeTruthy();
  expect(commentDoneData.confirmToken).toBeNull();

  // Also post one direct app comment and verify it does NOT get viaClaude: true
  expect(
    (
      await ask(`/api/c/alpha/tasks/${taskId}/comments`, {
        method: 'POST',
        headers: almaHeaders,
        body: JSON.stringify({ body: 'Direct app comment.' }),
      })
    ).status,
  ).toBe(201);

  // 5. submit_task preview does NOT submit and returns a single-use confirmToken
  const submitPreview = await callTool(alma.tokens.access_token, 'submit_task', {
    taskId,
    note: 'Room booked and agenda posted.',
    links: ['https://example.com/room-204'],
  });
  expect(submitPreview?.isError).toBeFalsy();
  const submitPreviewData = submitTaskOutputSchema.parse(submitPreview?.structuredContent);
  expect(submitPreviewData).toMatchObject({
    status: 'preview',
    taskId,
    note: 'Room booked and agenda posted.',
    links: ['https://example.com/room-204'],
  });
  expect(submitPreviewData.confirmToken).toBeTruthy();
  expect((await readTask())?.state).toBe('in progress');
  expect((await readTask())?.submission).toBeNull();

  // 6. submit_task with confirmed: true + confirmToken submits with viaClaude: true
  const submitDone = await callTool(alma.tokens.access_token, 'submit_task', {
    taskId,
    note: 'Room booked and agenda posted.',
    links: ['https://example.com/room-204'],
    confirmed: true,
    confirmToken: submitPreviewData.confirmToken ?? undefined,
  });
  expect(submitDone?.isError).toBeFalsy();
  const submitDoneData = submitTaskOutputSchema.parse(submitDone?.structuredContent);
  expect(submitDoneData.status).toBe('done');
  expect(submitDoneData.confirmToken).toBeNull();

  const finalTask = await readTask();
  expect(finalTask?.state).toBe('in review');
  expect(finalTask?.submission).toMatchObject({
    note: 'Room booked and agenda posted.',
    links: ['https://example.com/room-204'],
    viaClaude: true,
  });

  const activity = await readActivity();
  const claimedEvent = activity.find((entry) => entry.kind === 'claimed');
  const submittedEvent = activity.find((entry) => entry.kind === 'submitted');
  const claudeComment = activity.find(
    (entry) => entry.kind === 'comment' && entry.body === 'Booked room 204 for Tuesday.',
  );
  const directComment = activity.find(
    (entry) => entry.kind === 'comment' && entry.body === 'Direct app comment.',
  );
  expect(claimedEvent?.viaClaude).toBe(true);
  expect(submittedEvent?.viaClaude).toBe(true);
  expect(claudeComment?.viaClaude).toBe(true);
  expect(directComment?.viaClaude).toBeUndefined();
});

it('forbids browser API callers from forging viaClaude: true on claim, comment, or submit', async () => {
  const session = await signIn('alpha.member2');
  const headers = { ...ownPage, ...json, Cookie: session };
  const taskId = 'demo-alpha-task-1';

  // Claim rejects unexpected body keys such as viaClaude
  const forgedClaim = await ask(`/api/c/alpha/tasks/${taskId}/claim`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ viaClaude: true }),
  });
  expect(forgedClaim.status).toBe(400);

  // Normal claim works and leaves viaClaude unset
  expect(
    (await ask(`/api/c/alpha/tasks/${taskId}/claim`, { method: 'POST', headers })).status,
  ).toBe(200);

  // Comment rejects viaClaude: true (z.strictObject)
  const forgedComment = await ask(`/api/c/alpha/tasks/${taskId}/comments`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body: 'Trying to spoof Claude', viaClaude: true }),
  });
  expect(forgedComment.status).toBe(400);

  // Submit rejects viaClaude: true (z.strictObject)
  const forgedSubmit = await ask(`/api/c/alpha/tasks/${taskId}/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      note: 'Trying to spoof Claude',
      links: ['https://example.com/spoof'],
      viaClaude: true,
    }),
  });
  expect(forgedSubmit.status).toBe(400);

  const activity = activitySchema.parse(
    await (
      await ask(`/api/c/alpha/tasks/${taskId}/activity`, { headers: { Cookie: session } })
    ).json(),
  ).activity;
  expect(activity.some((entry) => entry.viaClaude)).toBe(false);
});

it('enforces existing task permissions and state rules on write tools in both preview and confirmed modes', async () => {
  const lead = await approvedBy('alpha.lead');
  const alma = await approvedBy('alpha.member1');
  const anton = await approvedBy('alpha.member2');
  const leadHeaders = { ...ownPage, ...json, Cookie: lead.session };

  // Create a draft task that regular members cannot see or act on
  const draftRes = await ask('/api/c/alpha/tasks', {
    method: 'POST',
    headers: leadHeaders,
    body: JSON.stringify({
      title: 'Lead draft only',
      why: '',
      done: '',
      teamId: null,
      size: 'small',
      due: null,
      playbookId: null,
      state: 'draft',
    }),
  });
  expect(draftRes.status).toBe(201);
  const { id: draftId } = await draftRes.json<{ id: string }>();

  // Cannot claim or comment on a draft task
  for (const confirmed of [false, true]) {
    expect(
      await callTool(alma.tokens.access_token, 'claim_task', { taskId: draftId, confirmed }),
    ).toMatchObject({ isError: true });
    expect(
      await callTool(alma.tokens.access_token, 'comment_on_task', {
        taskId: draftId,
        body: 'Should fail',
        confirmed,
      }),
    ).toMatchObject({ isError: true });
  }

  // Alma claims demo-alpha-task-1 (via preview + confirmToken); Anton cannot claim it or submit it
  const claimPreview = await callTool(alma.tokens.access_token, 'claim_task', {
    taskId: 'demo-alpha-task-1',
  });
  const claimToken = claimTaskOutputSchema.parse(claimPreview?.structuredContent).confirmToken;
  expect(claimToken).toBeTruthy();
  expect(
    (
      await callTool(alma.tokens.access_token, 'claim_task', {
        taskId: 'demo-alpha-task-1',
        confirmed: true,
        confirmToken: claimToken ?? undefined,
      })
    )?.isError,
  ).toBeFalsy();

  for (const confirmed of [false, true]) {
    expect(
      await callTool(anton.tokens.access_token, 'claim_task', {
        taskId: 'demo-alpha-task-1',
        confirmed,
      }),
    ).toMatchObject({ isError: true });
    expect(
      await callTool(anton.tokens.access_token, 'submit_task', {
        taskId: 'demo-alpha-task-1',
        note: 'Not my task',
        links: ['https://example.com/not-mine'],
        confirmed,
      }),
    ).toMatchObject({ isError: true });
  }

  // Commenting with an unknown member mention fails in preview and confirmed modes
  for (const confirmed of [false, true]) {
    expect(
      await callTool(alma.tokens.access_token, 'comment_on_task', {
        taskId: 'demo-alpha-task-1',
        body: 'Ping @[member-does-not-exist]',
        confirmed,
      }),
    ).toMatchObject({ isError: true });
  }

  // Holding 3 tasks prevents claiming a 4th in both preview and confirmed modes
  const openTasks = openTasksOutputSchema.parse(
    (await callTool(alma.tokens.access_token, 'list_open_tasks'))?.structuredContent,
  ).tasks;
  expect(openTasks.length).toBeGreaterThanOrEqual(3);
  for (const extra of openTasks.slice(0, 2)) {
    const extraPreview = await callTool(alma.tokens.access_token, 'claim_task', {
      taskId: extra.id,
    });
    const extraToken = claimTaskOutputSchema.parse(extraPreview?.structuredContent).confirmToken;
    expect(
      (
        await callTool(alma.tokens.access_token, 'claim_task', {
          taskId: extra.id,
          confirmed: true,
          confirmToken: extraToken ?? undefined,
        })
      )?.isError,
    ).toBeFalsy();
  }
  const fourth = openTasks[2];
  if (!fourth) throw new Error('Expected a third open task.');
  for (const confirmed of [false, true]) {
    const refused = await callTool(alma.tokens.access_token, 'claim_task', {
      taskId: fourth.id,
      confirmed,
    });
    expect(refused).toMatchObject({ isError: true });
    expect(JSON.stringify(refused)).toContain('already hold 3 tasks');
  }
});

it('refuses confirmed write tools without a matching, unexpired, single-use server confirmToken (Epic 11 M1)', async () => {
  const base = new Date('2026-12-13T15:00:00.000Z');
  vi.spyOn(clock, 'now').mockReturnValue(base);
  const alma = await approvedBy('alpha.member1');
  const anton = await approvedBy('alpha.member2');
  const taskId = 'demo-alpha-task-1';

  const readTask = async () =>
    tasksSchema
      .parse(await (await ask('/api/c/alpha/tasks', { headers: { Cookie: alma.session } })).json())
      .tasks.find((entry) => entry.id === taskId);
  const readComments = async () =>
    activitySchema
      .parse(
        await (
          await ask(`/api/c/alpha/tasks/${taskId}/activity`, {
            headers: { Cookie: alma.session },
          })
        ).json(),
      )
      .activity.filter((entry) => entry.kind === 'comment');

  // 1. confirmed: true without confirmToken or with a forged token is refused without mutating.
  for (const confirmToken of [undefined, 'forged-token-0000']) {
    expect(
      await callTool(alma.tokens.access_token, 'claim_task', {
        taskId,
        confirmed: true,
        ...(confirmToken && { confirmToken }),
      }),
    ).toMatchObject({ isError: true });
    expect(
      await callTool(alma.tokens.access_token, 'comment_on_task', {
        taskId,
        body: 'No preview yet',
        confirmed: true,
        ...(confirmToken && { confirmToken }),
      }),
    ).toMatchObject({ isError: true });
  }
  expect((await readTask())?.state).toBe('open');
  expect(await readComments()).toHaveLength(0);

  // 2. Preview issued for Alma cannot be used by Anton, cannot be used with another action or taskId,
  //    and failed foreign/mismatched attempts do NOT burn Alma's valid token.
  const almaClaimPreview = claimTaskOutputSchema.parse(
    (await callTool(alma.tokens.access_token, 'claim_task', { taskId }))?.structuredContent,
  );
  const almaToken = almaClaimPreview.confirmToken;
  expect(almaToken).toBeTruthy();

  // Raw token is never stored in connector_records (only its SHA-256 hash).
  const storedRaw = await env.DIRECTORY.prepare('SELECT key, value FROM connector_records').all();
  expect(JSON.stringify(storedRaw.results)).not.toContain(almaToken ?? '');

  // Another member (Anton) cannot redeem Alma's token.
  expect(
    await callTool(anton.tokens.access_token, 'claim_task', {
      taskId,
      confirmed: true,
      confirmToken: almaToken ?? undefined,
    }),
  ).toMatchObject({ isError: true });

  // Alma cannot use a claim_task token for comment_on_task.
  expect(
    await callTool(alma.tokens.access_token, 'comment_on_task', {
      taskId,
      body: 'Cross-action hijack',
      confirmed: true,
      confirmToken: almaToken ?? undefined,
    }),
  ).toMatchObject({ isError: true });
  expect((await readTask())?.state).toBe('open');

  // Alma redeems her own valid claim_task token once -> succeeds.
  expect(
    (
      await callTool(alma.tokens.access_token, 'claim_task', {
        taskId,
        confirmed: true,
        confirmToken: almaToken ?? undefined,
      })
    )?.isError,
  ).toBeFalsy();
  expect((await readTask())?.state).toBe('in progress');

  // 3. Comment preview bound to exact body: altered body is refused, original body succeeds once, replay is refused!
  const commentPreview = commentOnTaskOutputSchema.parse(
    (
      await callTool(alma.tokens.access_token, 'comment_on_task', {
        taskId,
        body: 'Original approved comment.',
      })
    )?.structuredContent,
  );
  const commentToken = commentPreview.confirmToken;
  expect(commentToken).toBeTruthy();

  expect(
    await callTool(alma.tokens.access_token, 'comment_on_task', {
      taskId,
      body: 'Altered malicious comment!',
      confirmed: true,
      confirmToken: commentToken ?? undefined,
    }),
  ).toMatchObject({ isError: true });
  expect(await readComments()).toHaveLength(0);

  expect(
    (
      await callTool(alma.tokens.access_token, 'comment_on_task', {
        taskId,
        body: 'Original approved comment.',
        confirmed: true,
        confirmToken: commentToken ?? undefined,
      })
    )?.isError,
  ).toBeFalsy();
  expect(await readComments()).toHaveLength(1);

  // Reusing the exact same confirmToken a second time is refused without posting a duplicate comment!
  expect(
    await callTool(alma.tokens.access_token, 'comment_on_task', {
      taskId,
      body: 'Original approved comment.',
      confirmed: true,
      confirmToken: commentToken ?? undefined,
    }),
  ).toMatchObject({ isError: true });
  expect(await readComments()).toHaveLength(1);

  // 4. Submit preview: altered note/links refused, expired token (> 10 minutes) refused without submitting.
  const submitPreview = submitTaskOutputSchema.parse(
    (
      await callTool(alma.tokens.access_token, 'submit_task', {
        taskId,
        note: 'Finished slides.',
        links: ['https://example.com/slides'],
      })
    )?.structuredContent,
  );
  const submitToken = submitPreview.confirmToken;
  expect(submitToken).toBeTruthy();

  expect(
    await callTool(alma.tokens.access_token, 'submit_task', {
      taskId,
      note: 'Finished slides.',
      links: ['https://example.com/evil-link'],
      confirmed: true,
      confirmToken: submitToken ?? undefined,
    }),
  ).toMatchObject({ isError: true });

  // Advance clock past the 10-minute preview TTL -> confirmToken is expired and refused.
  vi.spyOn(clock, 'now').mockReturnValue(new Date(base.getTime() + 10 * 60_000 + 1_000));
  expect(
    await callTool(alma.tokens.access_token, 'submit_task', {
      taskId,
      note: 'Finished slides.',
      links: ['https://example.com/slides'],
      confirmed: true,
      confirmToken: submitToken ?? undefined,
    }),
  ).toMatchObject({ isError: true });
  expect((await readTask())?.state).toBe('in progress');
  expect((await readTask())?.submission).toBeNull();
});

it('tracks connector status & lastUsedAt, enforces X-Expected-Member 412, and durably revokes tokens and refreshes on disconnect', async () => {
  const session = await signIn('alpha.member1');
  const memberId = 'member-demo-alpha.member1';
  const wrongMember = 'member-demo-alpha.member2';

  // Before connecting: connected is false
  const initialRes = await ask('/api/c/alpha/connector/approvals', {
    headers: { Cookie: session, 'X-Expected-Member': memberId },
  });
  expect(initialRes.status).toBe(200);
  expect(connectorStatusSchema.parse(await initialRes.json())).toEqual({
    connected: false,
    approvalCount: 0,
    lastUsedAt: null,
  });

  // X-Expected-Member mismatch returns 412 on both GET and DELETE
  expect(
    (
      await ask('/api/c/alpha/connector/approvals', {
        headers: { Cookie: session, 'X-Expected-Member': wrongMember },
      })
    ).status,
  ).toBe(412);
  expect(
    (
      await ask('/api/c/alpha/connector/approvals', {
        method: 'DELETE',
        headers: { ...ownPage, Cookie: session, 'X-Expected-Member': wrongMember },
      })
    ).status,
  ).toBe(412);

  // Connect and call a tool: connected becomes true and lastUsedAt is populated
  const first = await approvedBy('alpha.member1');
  const beforeUse = connectorStatusSchema.parse(
    await (
      await ask('/api/c/alpha/connector/approvals', {
        headers: { Cookie: first.session, 'X-Expected-Member': memberId },
      })
    ).json(),
  );
  expect(beforeUse).toEqual({ connected: true, approvalCount: 1, lastUsedAt: null });

  expect((await call(first.tokens.access_token)).status).toBe(200);
  const afterUse = connectorStatusSchema.parse(
    await (
      await ask('/api/c/alpha/connector/approvals', {
        headers: { Cookie: first.session, 'X-Expected-Member': memberId },
      })
    ).json(),
  );
  expect(afterUse.connected).toBe(true);
  expect(afterUse.approvalCount).toBe(1);
  expect(afterUse.lastUsedAt).not.toBeNull();

  // Snapshot the grant & token rows before disconnect so we can also prove the durable revocation
  // watermark still blocks them even if a racing renewal or partial cleanup left rows behind.
  const snapshotBefore = (
    await env.DIRECTORY.prepare(
      "SELECT key, value, metadata, expires_at FROM connector_records WHERE key LIKE 'grant:demo-alpha.member1:%' OR key LIKE 'token:demo-alpha.member1:%'",
    ).all<{ key: string; value: string; metadata: string | null; expires_at: number | null }>()
  ).results;
  expect(snapshotBefore.length).toBeGreaterThanOrEqual(2);

  // Disconnect through settings route
  const disconnected = await ask('/api/c/alpha/connector/approvals', {
    method: 'DELETE',
    headers: { ...ownPage, Cookie: first.session, 'X-Expected-Member': memberId },
  });
  expect(disconnected.status).toBe(204);

  // Status immediately reports disconnected with null lastUsedAt
  expect(
    connectorStatusSchema.parse(
      await (
        await ask('/api/c/alpha/connector/approvals', {
          headers: { Cookie: first.session, 'X-Expected-Member': memberId },
        })
      ).json(),
    ),
  ).toEqual({ connected: false, approvalCount: 0, lastUsedAt: null });

  // Existing access token and refresh token both fail immediately
  expect((await call(first.tokens.access_token)).status).toBe(401);
  expect(await (await renewed(first.tokens.refresh_token, first.clientId)).json()).toMatchObject({
    error: 'invalid_grant',
  });

  // Simulate an in-flight renewal / partial cleanup restoring old grant & token rows:
  // the durable revocation watermark still rejects BOTH the access token and refresh token!
  for (const row of snapshotBefore) {
    await env.DIRECTORY.prepare(
      'INSERT OR REPLACE INTO connector_records (key, value, metadata, expires_at) VALUES (?, ?, ?, ?)',
    )
      .bind(row.key, row.value, row.metadata, row.expires_at)
      .run();
  }
  expect((await call(first.tokens.access_token)).status).toBe(401);
  expect(await (await renewed(first.tokens.refresh_token, first.clientId)).json()).toMatchObject({
    error: 'invalid_grant',
  });
  // Status still honestly reports disconnected despite stale pre-revocation grant rows
  expect(
    connectorStatusSchema.parse(
      await (
        await ask('/api/c/alpha/connector/approvals', {
          headers: { Cookie: first.session, 'X-Expected-Member': memberId },
        })
      ).json(),
    ),
  ).toEqual({ connected: false, approvalCount: 0, lastUsedAt: null });

  // Reconnecting after disconnect works cleanly while the old token remains permanently dead
  const reconnected = await approvedBy('alpha.member1');
  expect((await call(reconnected.tokens.access_token)).status).toBe(200);
  expect((await call(first.tokens.access_token)).status).toBe(401);
  expect(
    connectorStatusSchema.parse(
      await (
        await ask('/api/c/alpha/connector/approvals', {
          headers: { Cookie: reconnected.session, 'X-Expected-Member': memberId },
        })
      ).json(),
    ).connected,
  ).toBe(true);
});

it('strictly advances revokedAt across disconnect, reconnect, and disconnect at the exact same timestamp', async () => {
  const fixedNow = new Date();
  vi.spyOn(clock, 'now').mockReturnValue(fixedNow);
  const memberId = 'member-demo-alpha.member1';

  // 1. Initial connection and disconnect at timestamp T (revokedAt = T)
  const first = await approvedBy('alpha.member1');
  expect((await call(first.tokens.access_token)).status).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/connector/approvals', {
        method: 'DELETE',
        headers: { ...ownPage, Cookie: first.session, 'X-Expected-Member': memberId },
      })
    ).status,
  ).toBe(204);

  // 2. Reconnect at the exact same timestamp T (approvedAt = T + 1)
  const second = await approvedBy('alpha.member1');
  expect((await call(second.tokens.access_token)).status).toBe(200);

  // Snapshot the reconnected grant & token rows before the second disconnect
  const snapshotSecond = (
    await env.DIRECTORY.prepare(
      "SELECT key, value, metadata, expires_at FROM connector_records WHERE key LIKE 'grant:demo-alpha.member1:%' OR key LIKE 'token:demo-alpha.member1:%'",
    ).all<{ key: string; value: string; metadata: string | null; expires_at: number | null }>()
  ).results;
  expect(snapshotSecond.length).toBeGreaterThanOrEqual(2);

  // 3. Disconnect again at the exact same timestamp T (revokedAt must advance to T + 1)
  expect(
    (
      await ask('/api/c/alpha/connector/approvals', {
        method: 'DELETE',
        headers: { ...ownPage, Cookie: second.session, 'X-Expected-Member': memberId },
      })
    ).status,
  ).toBe(204);

  // 4. Restore the reconnected grant & token rows to simulate a racing renewal or partial cleanup:
  // the strictly advanced watermark (T + 1) must still reject both access and refresh tokens.
  for (const row of snapshotSecond) {
    await env.DIRECTORY.prepare(
      'INSERT OR REPLACE INTO connector_records (key, value, metadata, expires_at) VALUES (?, ?, ?, ?)',
    )
      .bind(row.key, row.value, row.metadata, row.expires_at)
      .run();
  }
  expect((await call(second.tokens.access_token)).status).toBe(401);
  expect(await (await renewed(second.tokens.refresh_token, second.clientId)).json()).toMatchObject({
    error: 'invalid_grant',
  });
  expect(
    connectorStatusSchema.parse(
      await (
        await ask('/api/c/alpha/connector/approvals', {
          headers: { Cookie: second.session, 'X-Expected-Member': memberId },
        })
      ).json(),
    ),
  ).toEqual({ connected: false, approvalCount: 0, lastUsedAt: null });

  // 5. A third reconnect at the same timestamp T (approvedAt = T + 2) still works
  const third = await approvedBy('alpha.member1');
  expect((await call(third.tokens.access_token)).status).toBe(200);
  expect((await call(second.tokens.access_token)).status).toBe(401);
});

// --- Epic 11 Security Gate: Distinct OAuth scopes & fail-closed legacy grant enforcement ---

/** Lists the tool names visible to `token` over `/mcp`. */
async function listedToolNames(token: string) {
  const response = await call(token, connector, {}, { method: 'tools/list', params: {} });
  expect(response.status).toBe(200);
  const { tools } = (await resultOf(response)) as { tools: { name: string }[] };
  return tools.map((tool) => tool.name);
}

/** Sends a `tools/call` envelope and returns the raw parsed JSON-RPC body (result or error). */
async function rawToolCall(token: string, name: string, args: Record<string, unknown> = {}) {
  const response = await call(
    token,
    connector,
    {},
    { method: 'tools/call', params: { name, arguments: args } },
  );
  expect(response.status, name).toBe(200);
  const body = await response.text();
  const [, data = body] = /^data: (.*)$/m.exec(body) ?? [];
  return JSON.parse(data) as {
    result?: Record<string, unknown>;
    error?: { code: number; message: string };
  };
}

it('honors narrow scope=identity without escalating, blocks all read/write tools, and keeps refresh narrow', async () => {
  const narrow = await approvedBy('alpha.member1', undefined, 'identity');
  expect(narrow.tokens.scope).toBe('identity');

  // Only who_am_i is listed and callable.
  expect(await listedToolNames(narrow.tokens.access_token)).toEqual(['who_am_i']);
  expect(await saidBy(await call(narrow.tokens.access_token))).toEqual({
    name: 'Alma Example',
    chapter: 'Alpha',
  });

  // None of the 5 read tools or 3 write tools may run or reach the chapter store.
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  for (const [name, args] of [
    ['list_my_tasks', {}],
    ['list_open_tasks', {}],
    ['get_task', { taskId: 'demo-alpha-task-1' }],
    ['find_playbook', { topic: 'meetup' }],
    ['list_upcoming_events', {}],
    ['claim_task', { taskId: 'demo-alpha-task-1', confirmed: true }],
    ['comment_on_task', { taskId: 'demo-alpha-task-1', body: 'Escalation test', confirmed: true }],
    [
      'submit_task',
      {
        taskId: 'demo-alpha-task-1',
        note: 'Escalation test',
        links: ['https://example.com/escalation'],
        confirmed: true,
      },
    ],
  ] as const) {
    const response = await rawToolCall(narrow.tokens.access_token, name, { ...args });
    expect(response.result, `${name} must not return a result`).toBeUndefined();
    expect(response.error?.code, `${name} must be refused`).toBe(-32602);
    expect(JSON.stringify(response), `${name} must leak no chapter data`).not.toMatch(
      /Book a room|Prepare a meetup|Winter welcome/,
    );
  }
  expect(reached).not.toHaveBeenCalled();

  // Refreshing preserves ['identity'] and cannot escalate even if the client asks for broader scopes.
  const refreshSame = await renewed(narrow.tokens.refresh_token, narrow.clientId);
  expect(refreshSame.status).toBe(200);
  const rotated = await refreshSame.json<{
    access_token: string;
    refresh_token: string;
    scope?: string;
  }>();
  expect(rotated.scope).toBe('identity');
  expect(await listedToolNames(rotated.access_token)).toEqual(['who_am_i']);

  const refreshEscalated = await ask('/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: rotated.refresh_token,
      client_id: narrow.clientId,
      scope: 'identity chapter:read tasks:write',
    }),
  });
  expect(refreshEscalated.status).toBe(200);
  const clamped = await refreshEscalated.json<{ access_token: string; scope?: string }>();
  expect(clamped.scope).toBe('identity');
  expect(await listedToolNames(clamped.access_token)).toEqual(['who_am_i']);
});

it('keeps pre-Epic-11 legacy identity-only grants (missing approval.scopes) restricted to who_am_i across use and refresh', async () => {
  const client = await clientAsking(onThisDevice, register(onThisDevice), 'identity');
  const oauth = connectorHelpers(env, origin);
  const parsed = await oauth.parseAuthRequest(
    new Request(`${origin}/authorize?${client.request.toString()}`),
  );
  // Complete an authorization exactly as Epic 1 did: scope ['identity'] and props WITHOUT `scopes`.
  const { redirectTo } = await oauth.completeAuthorization({
    request: parsed,
    userId: 'demo-alpha.member1',
    metadata: { chapterId: 'demo-alpha', approvedAt: Date.now() },
    scope: ['identity'],
    props: { userId: 'demo-alpha.member1', chapterId: 'demo-alpha', approvedAt: Date.now() },
  });
  const code = new URL(redirectTo).searchParams.get('code') ?? '';
  const traded = await client.trade(code);
  expect(traded.status).toBe(200);
  const tokens = await traded.json<{
    access_token: string;
    refresh_token: string;
    scope?: string;
  }>();
  expect(tokens.scope).toBe('identity');

  expect(await listedToolNames(tokens.access_token)).toEqual(['who_am_i']);
  expect(await saidBy(await call(tokens.access_token))).toEqual({
    name: 'Alma Example',
    chapter: 'Alpha',
  });
  const readAttempt = await rawToolCall(tokens.access_token, 'list_open_tasks');
  expect(readAttempt.error?.code).toBe(-32602);
  const writeAttempt = await rawToolCall(tokens.access_token, 'claim_task', {
    taskId: 'demo-alpha-task-1',
    confirmed: true,
  });
  expect(writeAttempt.error?.code).toBe(-32602);

  // Refreshing the legacy grant never silently upgrades it to chapter:read or tasks:write.
  const refreshed = await renewed(tokens.refresh_token, client.clientId);
  expect(refreshed.status).toBe(200);
  const renewedTokens = await refreshed.json<{ access_token: string; scope?: string }>();
  expect(renewedTokens.scope).toBe('identity');
  expect(await listedToolNames(renewedTokens.access_token)).toEqual(['who_am_i']);

  // Epic 11 L2: even if a grant carries broader OAuth scope strings while props omit `scopes`,
  // `tokenExchangeCallback` returns `accessTokenScope` so `/oauth/token` reports `identity` only.
  const broadClient = await clientAsking(
    onThisDevice,
    register(onThisDevice),
    connectorScopes.join(' '),
  );
  const broadParsed = await oauth.parseAuthRequest(
    new Request(`${origin}/authorize?${broadClient.request.toString()}`),
  );
  const { redirectTo: broadRedirect } = await oauth.completeAuthorization({
    request: broadParsed,
    userId: 'demo-alpha.member1',
    metadata: { chapterId: 'demo-alpha', approvedAt: Date.now() },
    scope: [...connectorScopes],
    props: { userId: 'demo-alpha.member1', chapterId: 'demo-alpha', approvedAt: Date.now() },
  });
  const broadCode = new URL(broadRedirect).searchParams.get('code') ?? '';
  const broadTraded = await broadClient.trade(broadCode);
  expect(broadTraded.status).toBe(200);
  const narrowed = await broadTraded.json<{ access_token: string; scope?: string }>();
  expect(narrowed.scope).toBe('identity');
  expect(await listedToolNames(narrowed.access_token)).toEqual(['who_am_i']);
});

it('grants read tools only for identity + chapter:read and refuses write tools', async () => {
  const readOnly = await approvedBy('alpha.member1', undefined, 'identity chapter:read');
  expect(readOnly.tokens.scope).toBe('identity chapter:read');

  expect(await listedToolNames(readOnly.tokens.access_token)).toEqual([
    'who_am_i',
    'list_my_tasks',
    'list_open_tasks',
    'get_task',
    'find_playbook',
    'list_upcoming_events',
  ]);

  // Read tools work cleanly.
  const openTasks = openTasksOutputSchema.parse(
    (await callTool(readOnly.tokens.access_token, 'list_open_tasks'))?.structuredContent,
  );
  expect(openTasks.tasks.length).toBeGreaterThan(0);

  // Write tools are not listed and are refused without touching the chapter store.
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  for (const [name, args] of [
    ['claim_task', { taskId: 'demo-alpha-task-1', confirmed: false }],
    ['claim_task', { taskId: 'demo-alpha-task-1', confirmed: true }],
    ['comment_on_task', { taskId: 'demo-alpha-task-1', body: 'No write scope', confirmed: true }],
    [
      'submit_task',
      {
        taskId: 'demo-alpha-task-1',
        note: 'No write scope',
        links: ['https://example.com/nope'],
        confirmed: true,
      },
    ],
  ] as const) {
    const refused = await rawToolCall(readOnly.tokens.access_token, name, { ...args });
    expect(refused.result, name).toBeUndefined();
    expect(refused.error?.code, name).toBe(-32602);
  }
  expect(reached).not.toHaveBeenCalled();
});

it('defaults omitted scope to all three scopes, allows refresh downscoping, and rejects unknown scopes with invalid_scope', async () => {
  const session = await signIn('alpha.member1');

  // Omitted scope defaults to all 3 supported scopes and grants all 9 tools.
  const omitted = await approvedBy('alpha.member1', undefined, null);
  expect(omitted.tokens.scope).toBe('identity chapter:read tasks:write');
  expect(await listedToolNames(omitted.tokens.access_token)).toHaveLength(9);

  // Downscoping on refresh narrows the issued access token to identity alone.
  const downscoped = await ask('/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: omitted.tokens.refresh_token,
      client_id: omitted.clientId,
      scope: 'identity',
    }),
  });
  expect(downscoped.status).toBe(200);
  const narrowToken = await downscoped.json<{ access_token: string; scope?: string }>();
  expect(narrowToken.scope).toBe('identity');
  expect(await listedToolNames(narrowToken.access_token)).toEqual(['who_am_i']);

  // Unknown scopes are rejected with invalid_scope back to the client without creating a consent transaction.
  for (const badScope of ['admin', 'identity chapter:admin']) {
    const badClient = await clientAsking(claude, register(claude), badScope);
    const { shown } = await consentScreen(session, 'alpha', badClient.request);
    expect(shown, badScope).not.toHaveProperty('handle');
    const { continueAt = '' } = shown && 'continueAt' in shown ? shown : {};
    const redirected = new URL(continueAt);
    expect(`${redirected.origin}${redirected.pathname}`).toBe(claude);
    expect(redirected.searchParams.get('error')).toBe('invalid_scope');
  }
  expect((await records()).filter(({ key }) => String(key).startsWith('transaction:'))).toEqual([]);
});

it('enforces per-tool scope checks inside read and write handlers as defense-in-depth without touching chapter storage', async () => {
  const narrowApproval = {
    userId: 'demo-alpha.member1',
    chapterId: 'demo-alpha',
    scopes: ['identity'] as const,
  };
  const server = new McpServer({ name: 'defense-in-depth', version: '1' });
  registerReadTools(server, env, narrowApproval);
  registerWriteTools(server, env, narrowApproval);
  const handler = createMcpHandler(() => server);
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  for (const [name, args, expectedScopePhrase] of [
    ['list_my_tasks', {}, 'grant chapter access'],
    ['list_open_tasks', {}, 'grant chapter access'],
    ['get_task', { taskId: 'demo-alpha-task-1' }, 'grant chapter access'],
    ['find_playbook', { topic: 'meetup' }, 'grant chapter access'],
    ['list_upcoming_events', {}, 'grant chapter access'],
    ['claim_task', { taskId: 'demo-alpha-task-1', confirmed: true }, 'grant task access'],
    [
      'comment_on_task',
      { taskId: 'demo-alpha-task-1', body: 'Blocked', confirmed: true },
      'grant task access',
    ],
    [
      'submit_task',
      {
        taskId: 'demo-alpha-task-1',
        note: 'Blocked',
        links: ['https://example.com/blocked'],
        confirmed: true,
      },
      'grant task access',
    ],
  ] as const) {
    const res = await handler.fetch(
      new Request(connector, {
        method: 'POST',
        headers: { ...json, Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
    );
    const parsed = await resultOf(res);
    expect(parsed, name).toMatchObject({ isError: true });
    expect(JSON.stringify(parsed), name).toContain(expectedScopePhrase);
    expect(JSON.stringify(parsed), name).toContain('Reconnect Claude in your profile settings');
  }
  expect(reached).not.toHaveBeenCalled();
});
