import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import { deliver } from '../chapter/mail';
import worker from '../index';
import {
  deliverEmail,
  hasProductionMailConfig,
  httpsOriginOf,
  mailModeOf,
  publicOriginOf,
  renderEmail,
  reportMailFailure,
  resendEmailAdapter,
  resendEndpoint,
} from './deliver';

const productionOrigin = 'https://dk.nucleate.app';
const resendApiKey = 're_test_demo_key_never_logged_12345';
const resendFrom = 'Nucleate <noreply@nucleate.app>';
const maintainerEmail = 'maintainers@example-maintainers.test';
const seedHeader = { Authorization: `Bearer ${env.SEED_TOKEN}` };
const operatorHeader = { Authorization: `Bearer ${env.OPERATOR_TOKEN}` };
const jsonHeader = { 'Content-Type': 'application/json' };

/** Production Worker environment with Resend + EU-stubbed Durable Object namespace for tests. */
const prodEnv = (overrides: Partial<Env> = {}): Env => ({
  ...env,
  ENVIRONMENT: 'production',
  APP_ORIGIN: productionOrigin,
  EMAIL_PROVIDER: 'resend',
  RESEND_FROM: resendFrom,
  RESEND_API_KEY: resendApiKey,
  MAINTAINER_EMAIL: maintainerEmail,
  CHAPTER: { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'],
  ...overrides,
});

interface CapturedResendCall {
  url: string;
  method: string;
  headers: Headers;
  body: { from: string; to: string[]; subject: string; text: string; html: string };
  signal: AbortSignal | null | undefined;
  redirect: RequestInit['redirect'];
}

function mockResendFetch(responder?: (call: CapturedResendCall) => Response | Promise<Response>) {
  const calls: CapturedResendCall[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    const call: CapturedResendCall = {
      url,
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: bodyText
        ? (JSON.parse(bodyText) as CapturedResendCall['body'])
        : ({} as CapturedResendCall['body']),
      signal: init?.signal,
      redirect: init?.redirect,
    };
    calls.push(call);
    if (responder) return responder(call);
    return new Response(JSON.stringify({ id: `email_${calls.length}` }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return { calls, spy };
}

async function ask(
  path: string,
  init: RequestInit = {},
  where: Env = env,
  requestOrigin = 'https://spoofed-host.example',
) {
  const after = createExecutionContext();
  const response = await worker.fetch(new Request(requestOrigin + path, init), where, after);
  await waitOnExecutionContext(after);
  return response;
}

const outboxRows = async () =>
  (await env.DIRECTORY.prepare('SELECT id, "to", link, message FROM outbox').all()).results;

beforeEach(async () => {
  await env.DIRECTORY.exec(
    'DELETE FROM sessions; DELETE FROM login_tokens; DELETE FROM invitations; DELETE FROM outbox; DELETE FROM mail_receipts; DELETE FROM rate_limits',
  );
  expect(
    (
      await ask(
        '/api/demo/reset',
        { method: 'POST', headers: seedHeader },
        env,
        'https://nucleate.test',
      )
    ).status,
  ).toBe(204);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('HTTPS APP_ORIGIN and environment selection (Q48 & Rule 6)', () => {
  it('validates strict https:// origins and rejects http, paths, credentials, and malformed URLs', () => {
    expect(httpsOriginOf('https://dk.nucleate.app')).toBe('https://dk.nucleate.app');
    expect(httpsOriginOf(' https://dk.nucleate.app/ ')).toBe('https://dk.nucleate.app');
    expect(httpsOriginOf('http://dk.nucleate.app')).toBeUndefined();
    expect(httpsOriginOf('https://dk.nucleate.app/path')).toBeUndefined();
    expect(httpsOriginOf('https://dk.nucleate.app?a=1')).toBeUndefined();
    expect(httpsOriginOf('https://dk.nucleate.app#frag')).toBeUndefined();
    expect(httpsOriginOf('https://user:pass@dk.nucleate.app')).toBeUndefined();
    expect(httpsOriginOf('not-a-url')).toBeUndefined();
    expect(httpsOriginOf(undefined)).toBeUndefined();
  });

  it('enforces APP_ORIGIN in production and ignores untrusted request Host headers', () => {
    expect(
      publicOriginOf(
        { ENVIRONMENT: 'production', APP_ORIGIN: 'https://dk.nucleate.app/' },
        'https://evil.example/api/sign-in/links',
      ),
    ).toBe('https://dk.nucleate.app');

    expect(() =>
      publicOriginOf(
        { ENVIRONMENT: 'production', APP_ORIGIN: 'http://dk.nucleate.app' },
        'https://dk.nucleate.app/api/sign-in/links',
      ),
    ).toThrow(/https:\/\//);

    expect(() =>
      publicOriginOf(
        { ENVIRONMENT: 'production', APP_ORIGIN: undefined },
        'https://dk.nucleate.app/api/sign-in/links',
      ),
    ).toThrow(/APP_ORIGIN/);

    expect(
      publicOriginOf(
        { ENVIRONMENT: 'local', APP_ORIGIN: 'https://dk.nucleate.app' },
        'http://localhost:5181/api/sign-in/links',
      ),
    ).toBe('http://localhost:5181');

    expect(
      publicOriginOf(
        { ENVIRONMENT: 'preview', APP_ORIGIN: 'https://dk.nucleate.app' },
        'https://demo.nucleate.app/api/sign-in/links',
      ),
    ).toBe('https://demo.nucleate.app');
  });

  it('ALWAYS selects outbox in local and preview even if EMAIL_PROVIDER=resend is set', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    for (const environment of ['local', 'preview'] as const) {
      const configuredLikeProd = {
        ...env,
        ENVIRONMENT: environment,
        EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: resendApiKey,
        RESEND_FROM: resendFrom,
        APP_ORIGIN: productionOrigin,
      };
      expect(mailModeOf(configuredLikeProd)).toBe('outbox');
      expect(hasProductionMailConfig(configuredLikeProd)).toBe(false);
      const outcome = await deliverEmail(configuredLikeProd, {
        kind: 'sign-in',
        id: `id-${environment}`,
        to: 'alpha.lead@nucleate.test',
        link: 'https://demo.nucleate.app/sign-in#' + 'a'.repeat(64),
        createdAt: new Date('2026-12-17T10:00:00Z'),
      });
      expect(outcome).toEqual({ ok: true });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await outboxRows()).toHaveLength(2);
  });

  it('selects resend ONLY in production with complete configuration, and disabled otherwise', () => {
    expect(mailModeOf(prodEnv())).toBe('resend');
    expect(mailModeOf(prodEnv({ EMAIL_PROVIDER: 'outbox' }))).toBe('disabled');
    expect(mailModeOf(prodEnv({ RESEND_API_KEY: '' }))).toBe('disabled');
    expect(mailModeOf(prodEnv({ RESEND_FROM: '' }))).toBe('disabled');
    expect(mailModeOf(prodEnv({ APP_ORIGIN: 'http://dk.nucleate.app' }))).toBe('disabled');
    expect(mailModeOf({ ENVIRONMENT: undefined, EMAIL_PROVIDER: 'resend' })).toBe('disabled');
    expect(mailModeOf({ ENVIRONMENT: 'staging', EMAIL_PROVIDER: 'resend' })).toBe('disabled');
  });
});

describe('resendEmailAdapter', () => {
  it('posts expected Resend JSON payload, Bearer auth, Idempotency-Key, redirect:error, and timeout signal', async () => {
    const calls: { url: string | URL | Request; init: RequestInit | undefined }[] = [];
    const adapter = resendEmailAdapter(resendApiKey, (url, init) => {
      calls.push({ url, init });
      return Promise.resolve(new Response(JSON.stringify({ id: 're_msg_1' }), { status: 200 }));
    });
    const res = await adapter.send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Your Nucleate sign-in link',
      text: 'Sign in here',
      html: '<p>Sign in here</p>',
      idempotencyKey: 'sign-in:abc123',
    });
    expect(res).toEqual({ ok: true, id: 're_msg_1' });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(resendEndpoint);
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.redirect).toBe('error');
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal);
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get('Authorization')).toBe(`Bearer ${resendApiKey}`);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Idempotency-Key')).toBe('sign-in:abc123');
    const sentBody = calls[0]?.init?.body;
    expect(typeof sentBody).toBe('string');
    expect(JSON.parse(typeof sentBody === 'string' ? sentBody : '')).toEqual({
      from: resendFrom,
      to: ['member@example.org'],
      subject: 'Your Nucleate sign-in link',
      text: 'Sign in here',
      html: '<p>Sign in here</p>',
    });
  });

  it('classifies 429/5xx/network as retryable, 4xx as non-retryable, cancels error bodies, and omits sensitive data from reports', async () => {
    const cancel = vi.fn(() => Promise.resolve());
    const makeError = (status: number) => () => {
      const response = new Response('secret recipient@example.org details', { status });
      if (response.body) vi.spyOn(response.body, 'cancel').mockImplementation(cancel);
      return Promise.resolve(response);
    };

    const rateLimited = await resendEmailAdapter(resendApiKey, makeError(429)).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(rateLimited).toEqual({ ok: false, retryable: true, status: 429, reason: 'upstream' });

    const serverErr = await resendEmailAdapter(resendApiKey, makeError(503)).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(serverErr).toEqual({ ok: false, retryable: true, status: 503, reason: 'upstream' });

    const rejected = await resendEmailAdapter(resendApiKey, makeError(422)).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(rejected).toEqual({ ok: false, retryable: false, status: 422, reason: 'rejected' });
    expect(cancel).toHaveBeenCalledTimes(3);

    const networkErr = await resendEmailAdapter(resendApiKey, () =>
      Promise.reject(new Error('timeout')),
    ).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(networkErr).toEqual({ ok: false, retryable: true, reason: 'network' });

    const emptyKey = await resendEmailAdapter('   ', vi.fn()).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(emptyKey).toEqual({ ok: false, retryable: false, reason: 'misconfigured' });

    if (!rejected.ok) {
      const logLine = reportMailFailure('sign-in', rejected);
      expect(logLine).toBe('delivering sign-in email failed: rejected status=422');
      expect(logLine).not.toContain('member@example.org');
      expect(logLine).not.toContain(resendApiKey);
    }
  });
});

describe('renderEmail templates for all 6 kinds', () => {
  it('renders plain text + safe HTML and escapes HTML and CRLF in user-supplied fields', () => {
    const signIn = renderEmail({ kind: 'sign-in', link: 'https://dk.nucleate.app/sign-in#abc' });
    expect(signIn.subject).toBe('Your Nucleate sign-in link');
    expect(signIn.text).toContain('https://dk.nucleate.app/sign-in#abc');
    expect(signIn.html).toContain('href="https://dk.nucleate.app/sign-in#abc"');

    const invite = renderEmail({
      kind: 'invitation',
      chapterName: 'Nordic <script>alert(1)</script>\r\nBcc: evil@example.com',
      link: 'https://dk.nucleate.app/invitation#def',
    });
    expect(invite.subject).not.toMatch(/[\r\n]/);
    expect(invite.html).not.toContain('<script>');
    expect(invite.html).toContain('&lt;script&gt;');

    const mention = renderEmail({
      kind: 'mention',
      chapterName: 'Denmark',
      summary: 'Asta mentioned you on “Kickoff”.',
      link: 'https://dk.nucleate.app/dk/task/1',
      unsubscribeLink: 'https://dk.nucleate.app/settings/unsubscribe#tok1',
    });
    expect(mention.subject).toBe('[Denmark] You were mentioned on a task');
    expect(mention.text).toContain('https://dk.nucleate.app/settings/unsubscribe#tok1');
    expect(mention.html).toContain('href="https://dk.nucleate.app/settings/unsubscribe#tok1"');

    const review = renderEmail({
      kind: 'review',
      chapterName: 'Denmark',
      summary: 'Asta approved “Kickoff”.',
      link: 'https://dk.nucleate.app/dk/task/1',
      unsubscribeLink: 'https://dk.nucleate.app/settings/unsubscribe#tok2',
    });
    expect(review.subject).toBe('[Denmark] Update on your task review');

    const digest = renderEmail({
      kind: 'digest',
      chapterName: 'Denmark',
      summary: 'Week of 14 Dec · 09:00 Europe/Copenhagen',
      sections: [{ heading: 'Done', lines: ['Book hall — Alma'] }],
      link: 'https://dk.nucleate.app/dk/board',
      unsubscribeLink: 'https://dk.nucleate.app/settings/unsubscribe#tok3',
    });
    expect(digest.subject).toContain('Weekly digest');
    expect(digest.text).toContain('- Book hall — Alma');
    expect(digest.html).toContain('<li style="margin:0 0 6px;">Book hall — Alma</li>');

    const release = renderEmail({
      kind: 'release-notes',
      chapterName: 'Denmark',
      version: '1.3.0',
      subject: 'What’s new in nucleate.app (1.3.0) — Denmark',
      summary: 'Offline work and release notes.',
      sections: [{ heading: 'Highlights', lines: ['Works offline.'] }],
      link: 'https://dk.nucleate.app/dk/whats-new',
    });
    expect(release.subject).toBe('What’s new in nucleate.app (1.3.0) — Denmark');
    expect(release.html).toContain('https://dk.nucleate.app/dk/whats-new');

    const feedback = renderEmail({
      kind: 'maintainer-feedback',
      chapterName: 'Denmark',
      summary: 'Problem passed from Denmark',
      sections: [
        { heading: 'Feedback', lines: ['Button clipped', 'Sender: Anonymous (name not shared)'] },
      ],
      link: 'https://dk.nucleate.app/dk/feedback',
    });
    expect(feedback.subject).toBe('[nucleate.app feedback] Problem passed from Denmark');
    expect(feedback.text).toContain('Sender: Anonymous (name not shared)');
  });
});

describe('end-to-end production Resend wiring across all 6 outbound email paths', () => {
  it('1. sign-in links: sends via Resend using HTTPS APP_ORIGIN without demo door code, writes no outbox row, and token signs in', async () => {
    const { calls } = mockResendFetch();
    const where = prodEnv();

    const asked = await ask(
      '/api/sign-in/links',
      {
        method: 'POST',
        headers: { Origin: 'https://spoofed-host.example', ...jsonHeader },
        body: JSON.stringify({ email: 'alpha.member1@nucleate.test' }),
      },
      where,
      'https://spoofed-host.example',
    );
    expect(asked.status).toBe(204);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(resendEndpoint);
    expect(calls[0]?.headers.get('Authorization')).toBe(`Bearer ${resendApiKey}`);
    expect(calls[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(calls[0]?.body.from).toBe(resendFrom);
    expect(calls[0]?.body.to).toEqual(['alpha.member1@nucleate.test']);
    // Link uses configured HTTPS APP_ORIGIN, NEVER the untrusted request host.
    const match = /https:\/\/dk\.nucleate\.app\/sign-in#([0-9a-f]{64})/.exec(
      calls[0]?.body.text ?? '',
    );
    expect(match).not.toBeNull();
    expect(calls[0]?.body.text).not.toContain('spoofed-host.example');
    expect(await outboxRows()).toEqual([]);

    const opened = await ask(
      '/api/sign-in',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, ...jsonHeader },
        body: JSON.stringify({ token: match?.[1] }),
      },
      where,
      productionOrigin,
    );
    expect(opened.status).toBe(204);
    expect(opened.headers.get('Set-Cookie')).toContain('__Host-session=');
  });

  it('2. chapter creation + lead invitation + resend + member CSV import send via Resend with APP_ORIGIN and roll back on operator mail failure', async () => {
    const { calls, spy } = mockResendFetch();
    const where = prodEnv();
    const leadEmail = 'nordic.lead@example-chapter.org';

    // Create a chapter via POST /api/operator/chapters in production (no Origin header).
    const created = await ask(
      '/api/operator/chapters',
      {
        method: 'POST',
        headers: { ...operatorHeader, ...jsonHeader },
        body: JSON.stringify({ name: 'Nordic', slug: 'nordic', country: 'DK', lead: leadEmail }),
      },
      where,
      'https://untrusted-host.example',
    );
    expect(created.status).toBe(201);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body.to).toEqual([leadEmail]);
    expect(calls[0]?.body.subject).toContain('Nordic');
    const leadToken = /https:\/\/dk\.nucleate\.app\/invitation#([0-9a-f]{64})/.exec(
      calls[0]?.body.text ?? '',
    )?.[1];
    expect(leadToken).toBeTruthy();
    expect(await outboxRows()).toEqual([]);

    // Accept the lead invitation in production.
    const joined = await ask(
      '/api/invitation',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, ...jsonHeader },
        body: JSON.stringify({ token: leadToken }),
      },
      where,
      productionOrigin,
    );
    expect(joined.status).toBe(200);
    const cookie = (joined.headers.get('Set-Cookie') ?? '').split(';', 1)[0] ?? '';

    // Lead invites a member (any real domain works in production without demo door code).
    const invited = await ask(
      '/api/c/nordic/invitations',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: cookie, ...jsonHeader },
        body: JSON.stringify({ people: [{ email: 'member@example-chapter.org', role: 'member' }] }),
      },
      where,
      productionOrigin,
    );
    expect(invited.status).toBe(201);
    const pending = await invited.json<{ invitations: { id: string; email: string }[] }>();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.body.to).toEqual(['member@example-chapter.org']);
    expect(calls[1]?.body.text).toContain('https://dk.nucleate.app/invitation#');

    // Resend generates a fresh Idempotency-Key and new token.
    const invId = pending.invitations[0]?.id ?? '';
    const resent = await ask(
      `/api/c/nordic/invitations/${invId}/resend`,
      { method: 'POST', headers: { Origin: productionOrigin, Cookie: cookie } },
      where,
      productionOrigin,
    );
    expect(resent.status).toBe(204);
    expect(calls).toHaveLength(3);
    expect(calls[2]?.headers.get('Idempotency-Key')).not.toBe(
      calls[1]?.headers.get('Idempotency-Key'),
    );

    // Member CSV import sends invitations via Resend too.
    const imported = await ask(
      '/api/c/nordic/imports/members',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: cookie, ...jsonHeader },
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          people: [{ email: 'csv.guest@example-chapter.org', role: 'coordinator' }],
        }),
      },
      where,
      productionOrigin,
    );
    expect(imported.status).toBe(201);
    expect(calls).toHaveLength(4);
    expect(calls[3]?.body.to).toEqual(['csv.guest@example-chapter.org']);
    expect(await outboxRows()).toEqual([]);

    // Operator chapter creation rolls back cleanly when Resend fails, without logging secrets.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    spy.mockResolvedValueOnce(new Response('bad key', { status: 401 }));
    const failedCreate = await ask(
      '/api/operator/chapters',
      {
        method: 'POST',
        headers: { ...operatorHeader, ...jsonHeader },
        body: JSON.stringify({
          name: 'Baltic',
          slug: 'baltic',
          country: 'DK',
          lead: 'baltic.lead@example-chapter.org',
        }),
      },
      where,
      productionOrigin,
    );
    expect(failedCreate.status).toBe(500);
    const balticRow = await env.DIRECTORY.prepare(
      "SELECT * FROM chapters WHERE slug = 'baltic'",
    ).first();
    expect(balticRow).toBeNull();
    const errorText = logged.mock.calls.flat().map(String).join(' ');
    expect(errorText).not.toContain(resendApiKey);
    expect(errorText).not.toContain('baltic.lead@example-chapter.org');
  });

  it('3 & 4. chapter mention/review notifications & weekly Monday digests deliver via Resend, retry on 5xx, and support unsubscribe', async () => {
    const { calls, spy } = mockResendFetch();
    const where = prodEnv();
    const now = new Date('2026-12-14T09:00:00Z');
    const makeRow = (
      kind: 'mention' | 'review' | 'digest',
      id: string,
      summary: string,
      sections: { heading: string; lines: string[] }[] = [],
    ) => ({
      job: {
        id,
        memberId: 'member-demo-alpha.member1',
        kind,
        path: kind === 'digest' ? '/board' : '/task/demo-alpha-task-1',
        message: { kind, summary, sections },
        createdAt: now,
        retryAt: null,
      },
      userId: 'demo-alpha.member1',
      email: 'alpha.member1@nucleate.test',
      status: 'active' as const,
      preferenceRevision: 0,
    });

    // Transient 503 returns 'retry' without recording mail_receipts.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    spy.mockResolvedValueOnce(new Response('temporarily unavailable', { status: 503 }));
    const retried = await deliver(
      where,
      'demo-alpha',
      makeRow('mention', 'notice-mention-1', 'Asta mentioned you on “Welcome”.'),
      now,
    );
    expect(retried).toBe('retry');
    expect(await env.DIRECTORY.prepare('SELECT * FROM mail_receipts').all()).toMatchObject({
      results: [],
    });

    // Retry succeeds -> sends mention email with absolute task & unsubscribe links and records receipt.
    const sentMention = await deliver(
      where,
      'demo-alpha',
      makeRow('mention', 'notice-mention-1', 'Asta mentioned you on “Welcome”.'),
      now,
    );
    expect(sentMention).toBe('complete');

    // Review notification & weekly Monday digest both deliver cleanly via Resend.
    expect(
      await deliver(
        where,
        'demo-alpha',
        makeRow('review', 'notice-review-1', 'Asta approved “Welcome”.'),
        now,
      ),
    ).toBe('complete');
    expect(
      await deliver(
        where,
        'demo-alpha',
        makeRow('digest', 'digest-member-2026-12-14', 'Week of 14 Dec · 09:00 Europe/Copenhagen', [
          { heading: 'Done', lines: ['Welcome — Alma'] },
        ]),
        now,
      ),
    ).toBe('complete');

    expect(spy).toHaveBeenCalledTimes(4); // 1 failed 503 + 3 succeeded
    expect(calls).toHaveLength(3);
    const [mentionCall, reviewCall, digestCall] = calls;
    expect(mentionCall?.body.subject).toBe('[Alpha] You were mentioned on a task');
    expect(mentionCall?.body.text).toContain(
      'https://dk.nucleate.app/alpha/task/demo-alpha-task-1',
    );
    expect(reviewCall?.body.subject).toBe('[Alpha] Update on your task review');
    expect(digestCall?.body.subject).toContain('[Alpha] Weekly digest');
    expect(digestCall?.body.text).toContain('https://dk.nucleate.app/alpha/board');
    expect(digestCall?.body.text).toContain('- Welcome — Alma');
    expect(await outboxRows()).toEqual([]);

    // Unsubscribe link from the production email works via POST /api/unsubscribe in production!
    const stopToken = /https:\/\/dk\.nucleate\.app\/settings\/unsubscribe#([0-9a-f]{64})/.exec(
      mentionCall?.body.text ?? '',
    )?.[1];
    expect(stopToken).toBeTruthy();
    const unsub = await ask(
      '/api/unsubscribe',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, ...jsonHeader },
        body: JSON.stringify({ token: stopToken }),
      },
      where,
      productionOrigin,
    );
    expect(unsub.status).toBe(204);
  });

  it('5 & 6. release notes email blasts and maintainer feedback handoffs send via Resend in production', async () => {
    const { calls } = mockResendFetch();
    const where = prodEnv();
    vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-17T10:00:00Z'));

    // Sign in as alpha.lead and alpha.member1 locally to obtain session cookies (reused against prodEnv).
    const signInCookie = async (person: string) => {
      const door = await ask(
        `/api/demo/session/${person}`,
        { method: 'POST', headers: { Origin: 'https://nucleate.test' } },
        env,
        'https://nucleate.test',
      );
      expect(door.status).toBe(204);
      return (door.headers.get('Set-Cookie') ?? '').split(';', 1)[0] ?? '';
    };
    const leadCookie = await signInCookie('alpha.lead');
    const memberCookie = await signInCookie('alpha.member1');

    // Member opts into release notes and submits anonymous feedback.
    expect(
      (
        await ask(
          '/api/c/alpha/releases/preference',
          {
            method: 'PUT',
            headers: { Origin: productionOrigin, Cookie: memberCookie, ...jsonHeader },
            body: JSON.stringify({ optedIn: true }),
          },
          where,
          productionOrigin,
        )
      ).status,
    ).toBe(200);

    const sentRelease = await ask(
      '/api/c/alpha/releases/1.3.0/send',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
        body: JSON.stringify({ previewed: true }),
      },
      where,
      productionOrigin,
    );
    expect(sentRelease.status).toBe(200);
    expect(await sentRelease.json()).toMatchObject({ deliveredCount: 1 });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body.to).toEqual(['alpha.member1@nucleate.test']);
    expect(calls[0]?.body.text).toContain('https://dk.nucleate.app/alpha/whats-new');
    expect(calls[0]?.headers.get('Idempotency-Key')).toBe(
      'release-notes:demo-alpha:1.3.0:member-demo-alpha.member1',
    );

    // Maintainer feedback handoff sends to MAINTAINER_EMAIL in production without leaking anonymous sender.
    const submitFeedback = await ask(
      '/api/c/alpha/feedback',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: memberCookie, ...jsonHeader },
        body: JSON.stringify({
          clientId: crypto.randomUUID(),
          kind: 'problem',
          body: 'Calendar export button wraps on small phones.',
          page: '/alpha/events',
          appVersion: '0.1.0',
          shareNameWithMaintainers: false,
        }),
      },
      where,
      productionOrigin,
    );
    expect(submitFeedback.status).toBe(200);
    const { items } = await submitFeedback.json<{ items: { id: string }[] }>();
    const feedbackId = items[0]?.id ?? '';

    const passed = await ask(
      `/api/c/alpha/feedback/${feedbackId}/pass`,
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
        body: JSON.stringify({}),
      },
      where,
      productionOrigin,
    );
    expect(passed.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.body.to).toEqual([maintainerEmail]);
    expect(calls[1]?.body.subject).toBe('[nucleate.app feedback] Problem passed from Alpha');
    expect(calls[1]?.body.text).toContain('Calendar export button wraps on small phones.');
    expect(calls[1]?.body.text).toContain('Sender: Anonymous (name not shared)');
    expect(calls[1]?.body.text).toContain('https://dk.nucleate.app/alpha/feedback');
    expect(calls[1]?.body.text).not.toContain('Alma');
    expect(calls[1]?.headers.get('Idempotency-Key')).toBe(`maintainer-feedback:${feedbackId}`);
    expect(await outboxRows()).toEqual([]);

    // When MAINTAINER_EMAIL is unset in production, handoff succeeds without calling Resend.
    const submitSecond = await ask(
      '/api/c/alpha/feedback',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: memberCookie, ...jsonHeader },
        body: JSON.stringify({
          clientId: crypto.randomUUID(),
          kind: 'idea',
          body: 'Add dark mode later.',
          page: '/alpha/home',
          appVersion: '0.1.0',
          shareNameWithMaintainers: false,
        }),
      },
      where,
      productionOrigin,
    );
    const secondItems = (await submitSecond.json<{ items: { id: string }[] }>()).items;
    const secondId = secondItems.find((item) => item.id !== feedbackId)?.id ?? '';
    const passedWithoutMaintainer = await ask(
      `/api/c/alpha/feedback/${secondId}/pass`,
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
        body: JSON.stringify({}),
      },
      prodEnv({ MAINTAINER_EMAIL: undefined }),
      productionOrigin,
    );
    expect(passedWithoutMaintainer.status).toBe(200);
    expect(calls).toHaveLength(2);
  });
});
