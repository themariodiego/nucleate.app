import {
  createExecutionContext,
  runInDurableObject,
  waitOnExecutionContext,
} from 'cloudflare:test';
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
  resendBatchEndpoint,
  resendEmailAdapter,
  resendEndpoint,
  sendResendBatch,
} from './deliver';

const productionOrigin = 'https://dk.nucleate.app';
const resendApiKey = 're_test_demo_key_never_logged_12345';
const resendFrom = 'Nucleate <noreply@nucleate.app>';
const maintainerEmail = 'maintainers@example-maintainers.test';
const sessionSecret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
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
  SESSION_SECRET: sessionSecret,
  MAINTAINER_EMAIL: maintainerEmail,
  CHAPTER: { jurisdiction: () => env.CHAPTER } as unknown as Env['CHAPTER'],
  ...overrides,
});

interface SingleResendBody {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
}

interface CapturedResendCall {
  url: string;
  method: string;
  headers: Headers;
  rawBody: string;
  body: SingleResendBody;
  batchBody: SingleResendBody[];
  signal: AbortSignal | null | undefined;
  redirect: RequestInit['redirect'];
}

function mockResendFetch(responder?: (call: CapturedResendCall) => Response | Promise<Response>) {
  const calls: CapturedResendCall[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    // Construct a real workerd Request so runtime-invalid RequestInit options (such as
    // redirect: 'error' under compatibility_date 2026-11-19) fail loudly in tests.
    const request = new Request(input instanceof URL ? input.toString() : input, init);
    const url = request.url;
    const rawBody = typeof init?.body === 'string' ? init.body : '';
    const parsed: unknown = rawBody ? JSON.parse(rawBody) : {};
    const isBatch = Array.isArray(parsed);
    const call: CapturedResendCall = {
      url,
      method: request.method,
      headers: request.headers,
      rawBody,
      body: isBatch ? ({} as SingleResendBody) : (parsed as SingleResendBody),
      batchBody: isBatch ? (parsed as SingleResendBody[]) : [],
      signal: init?.signal,
      redirect: init?.redirect,
    };
    calls.push(call);
    if (responder) return responder(call);
    if (isBatch) {
      return new Response(
        JSON.stringify({
          data: call.batchBody.map((_, i) => ({ id: `batch_${calls.length}_${i}` })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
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

    // Non-production APP_ORIGIN fallback still rejects non-HTTP(S) schemes (Nit 10).
    expect(() =>
      publicOriginOf({ ENVIRONMENT: 'local', APP_ORIGIN: 'javascript:alert(1)' }),
    ).toThrow(/public origin/);
    expect(publicOriginOf({ ENVIRONMENT: 'local', APP_ORIGIN: 'http://localhost:5181' })).toBe(
      'http://localhost:5181',
    );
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
  it('posts expected Resend JSON payload, Bearer auth, Idempotency-Key, redirect:manual, and timeout signal', async () => {
    const calls: {
      url: string | URL | Request;
      init: RequestInit | undefined;
      request: Request;
    }[] = [];
    const adapter = resendEmailAdapter(resendApiKey, (url, init) => {
      const request = new Request(url instanceof URL ? url.toString() : url, init);
      calls.push({ url, init, request });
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
    expect(calls[0]?.init?.redirect).toBe('manual');
    expect(calls[0]?.request.redirect).toBe('manual');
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

  it('immediately rejects 302, 307, and opaque redirect responses without retrying or following, and cancels bodies', async () => {
    const instantSleep = vi.fn(() => Promise.resolve());
    for (const status of [302, 307] as const) {
      let attempts = 0;
      const cancel = vi.fn(() => Promise.resolve());
      const outcome = await resendEmailAdapter(resendApiKey, {
        maxAttempts: 3,
        sleep: instantSleep,
        fetch: (url, init) => {
          const request = new Request(url instanceof URL ? url.toString() : url, init);
          expect(request.redirect).toBe('manual');
          attempts += 1;
          const response = new Response('redirect body', {
            status,
            headers: { Location: 'https://evil.example/steal-auth' },
          });
          if (response.body) vi.spyOn(response.body, 'cancel').mockImplementation(cancel);
          return Promise.resolve(response);
        },
      }).send({
        from: resendFrom,
        to: 'member@example.org',
        subject: 'Test',
        text: 'Hi',
        html: '<p>Hi</p>',
      });
      expect(outcome).toEqual({ ok: false, retryable: false, status, reason: 'rejected' });
      expect(attempts).toBe(1);
      expect(cancel).toHaveBeenCalledTimes(1);
    }

    let opaqueAttempts = 0;
    const opaqueCancel = vi.fn(() => Promise.resolve());
    const opaqueOutcome = await resendEmailAdapter(resendApiKey, {
      maxAttempts: 3,
      sleep: instantSleep,
      fetch: (url, init) => {
        const request = new Request(url instanceof URL ? url.toString() : url, init);
        expect(request.redirect).toBe('manual');
        opaqueAttempts += 1;
        return Promise.resolve({
          ok: false,
          status: 0,
          type: 'opaqueredirect',
          headers: new Headers(),
          body: { cancel: opaqueCancel },
        } as unknown as Response);
      },
    }).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(opaqueOutcome).toEqual({ ok: false, retryable: false, status: 0, reason: 'rejected' });
    expect(opaqueAttempts).toBe(1);
    expect(opaqueCancel).toHaveBeenCalledTimes(1);
    expect(instantSleep).not.toHaveBeenCalled();
  });

  it('classifies 429/5xx/network as retryable, 4xx as non-retryable, cancels error bodies, and omits sensitive data from reports', async () => {
    const cancel = vi.fn(() => Promise.resolve());
    const instantSleep = vi.fn(() => Promise.resolve());
    const makeError =
      (status: number): typeof fetch =>
      (url, init) => {
        new Request(url instanceof URL ? url.toString() : url, init);
        const response = new Response('secret recipient@example.org details', { status });
        if (response.body) vi.spyOn(response.body, 'cancel').mockImplementation(cancel);
        return Promise.resolve(response);
      };

    const rateLimited = await resendEmailAdapter(resendApiKey, {
      fetch: makeError(429),
      maxAttempts: 1,
      sleep: instantSleep,
    }).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(rateLimited).toEqual({ ok: false, retryable: true, status: 429, reason: 'upstream' });

    const serverErr = await resendEmailAdapter(resendApiKey, {
      fetch: makeError(503),
      maxAttempts: 1,
      sleep: instantSleep,
    }).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(serverErr).toEqual({ ok: false, retryable: true, status: 503, reason: 'upstream' });

    const rejected = await resendEmailAdapter(resendApiKey, {
      fetch: makeError(422),
      maxAttempts: 3,
      sleep: instantSleep,
    }).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(rejected).toEqual({ ok: false, retryable: false, status: 422, reason: 'rejected' });
    // 4xx rejected is never retried even with maxAttempts=3.
    expect(instantSleep).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(3);

    const networkErr = await resendEmailAdapter(resendApiKey, {
      fetch: () => Promise.reject(new Error('timeout')),
      maxAttempts: 1,
      sleep: instantSleep,
    }).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(networkErr).toEqual({ ok: false, retryable: true, reason: 'network' });

    const emptyKey = await resendEmailAdapter('   ', { fetch: vi.fn<typeof fetch>() }).send({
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

  it('retries 429/5xx with capped Retry-After and chunks sendResendBatch at <= 100 emails per request', async () => {
    const delays: number[] = [];
    const sleep = (ms: number) => {
      delays.push(ms);
      return Promise.resolve();
    };
    let singleAttempt = 0;
    const retriedSingle = await resendEmailAdapter(resendApiKey, {
      sleep,
      fetch: (url, init) => {
        new Request(url instanceof URL ? url.toString() : url, init);
        singleAttempt += 1;
        if (singleAttempt === 1) {
          return Promise.resolve(
            new Response('slow down', { status: 429, headers: { 'Retry-After': '10' } }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ id: 'ok_after_429' }), { status: 200 }),
        );
      },
    }).send({
      from: resendFrom,
      to: 'member@example.org',
      subject: 'Test',
      text: 'Hi',
      html: '<p>Hi</p>',
      idempotencyKey: 'retry-key',
    });
    expect(retriedSingle).toEqual({ ok: true, id: 'ok_after_429' });
    expect(singleAttempt).toBe(2);
    // 10s Retry-After is safely capped at 2000ms inside a Worker request.
    expect(delays).toEqual([2_000]);

    // 120 emails chunk into 100 + 20 on POST /emails/batch with chunked idempotency keys;
    // chunk 1 succeeds, chunk 2 fails with 422 -> honest delivered/failed index split.
    const batchCalls: { url: string; key: string | null; size: number }[] = [];
    const emails = Array.from({ length: 120 }, (_, i) => ({
      kind: 'invitation' as const,
      id: `inv-${i}`,
      to: `member${i}@example-chapter.org`,
      chapterName: 'Nordic',
      link: `https://dk.nucleate.app/invitation#${String(i).padStart(64, '0')}`,
      createdAt: new Date('2026-12-17T10:00:00Z'),
    }));
    delays.length = 0;
    const batchResult = await sendResendBatch(prodEnv(), emails, 'batch-key', {
      sleep,
      fetch: (input, init) => {
        const request = new Request(input instanceof URL ? input.toString() : input, init);
        const raw = typeof init?.body === 'string' ? init.body : '[]';
        const items = JSON.parse(raw) as unknown[];
        batchCalls.push({
          url: request.url,
          key: request.headers.get('Idempotency-Key'),
          size: items.length,
        });
        if (batchCalls.length === 1) {
          return Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 }));
        }
        return Promise.resolve(new Response('invalid', { status: 422 }));
      },
    });
    expect(batchCalls).toEqual([
      { url: resendBatchEndpoint, key: 'batch-key:0', size: 100 },
      { url: resendBatchEndpoint, key: 'batch-key:1', size: 20 },
    ]);
    expect(delays).toEqual([550]);
    expect(batchResult.deliveredIndexes).toHaveLength(100);
    expect(batchResult.failedIndexes).toHaveLength(20);
    expect(batchResult.failedIndexes[0]).toBe(100);
    expect(batchResult.firstFailure).toEqual({
      ok: false,
      retryable: false,
      status: 422,
      reason: 'rejected',
    });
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

    // Lead invites multiple members -> uses Resend Batch API (POST /emails/batch) in one call.
    const batchInvited = await ask(
      '/api/c/nordic/invitations',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: cookie, ...jsonHeader },
        body: JSON.stringify({
          people: [
            { email: 'batch1@example-chapter.org', role: 'member' },
            { email: 'batch2@example-chapter.org', role: 'coordinator' },
          ],
        }),
      },
      where,
      productionOrigin,
    );
    expect(batchInvited.status).toBe(201);
    const batchCall = calls[calls.length - 1];
    expect(batchCall?.url).toBe(resendBatchEndpoint);
    expect(batchCall?.batchBody.map((item) => item.to[0])).toEqual([
      'batch1@example-chapter.org',
      'batch2@example-chapter.org',
    ]);

    // When Resend rejects invitations (0 delivered), returns 502 and rolls back D1 + chapter store.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    spy.mockResolvedValueOnce(new Response('rejected', { status: 422 }));
    const failedInvite = await ask(
      '/api/c/nordic/invitations',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: cookie, ...jsonHeader },
        body: JSON.stringify({
          people: [
            { email: 'rollback1@example-chapter.org', role: 'member' },
            { email: 'rollback2@example-chapter.org', role: 'member' },
          ],
        }),
      },
      where,
      productionOrigin,
    );
    expect(failedInvite.status).toBe(502);
    const pendingAfterFail = await (
      await ask(
        '/api/c/nordic/invitations',
        { headers: { Cookie: cookie } },
        where,
        productionOrigin,
      )
    ).json<{ invitations: { email: string }[] }>();
    expect(pendingAfterFail.invitations.map((i) => i.email)).not.toContain(
      'rollback1@example-chapter.org',
    );
    const d1Rollback = await env.DIRECTORY.prepare(
      "SELECT * FROM invitations WHERE email IN ('rollback1@example-chapter.org', 'rollback2@example-chapter.org')",
    ).all();
    expect(d1Rollback.results).toEqual([]);

    // Member CSV import (2+ people) uses Resend Batch API and rolls back on failure so same requestId retries cleanly.
    const failedImportId = crypto.randomUUID();
    spy.mockResolvedValueOnce(new Response('rejected', { status: 422 }));
    const failedImport = await ask(
      '/api/c/nordic/imports/members',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: cookie, ...jsonHeader },
        body: JSON.stringify({
          requestId: failedImportId,
          people: [
            { email: 'csv1@example-chapter.org', role: 'member' },
            { email: 'csv2@example-chapter.org', role: 'coordinator' },
          ],
        }),
      },
      where,
      productionOrigin,
    );
    expect(failedImport.status).toBe(502);

    const retriedImport = await ask(
      '/api/c/nordic/imports/members',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: cookie, ...jsonHeader },
        body: JSON.stringify({
          requestId: failedImportId,
          people: [
            { email: 'csv1@example-chapter.org', role: 'member' },
            { email: 'csv2@example-chapter.org', role: 'coordinator' },
          ],
        }),
      },
      where,
      productionOrigin,
    );
    expect(retriedImport.status).toBe(201);
    const importBatchCall = calls[calls.length - 1];
    expect(importBatchCall?.url).toBe(resendBatchEndpoint);
    expect(importBatchCall?.batchBody.map((item) => item.to[0])).toEqual([
      'csv1@example-chapter.org',
      'csv2@example-chapter.org',
    ]);
    expect(await outboxRows()).toEqual([]);

    // Operator chapter creation rolls back cleanly when Resend fails, without logging secrets.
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

  it('3 & 4. chapter mention/review notifications & weekly Monday digests send byte-identical payloads across retries and support unsubscribe', async () => {
    let failFirst = true;
    const { calls } = mockResendFetch(() => {
      if (failFirst) {
        failFirst = false;
        return new Response('temporarily unavailable', { status: 503 });
      }
      return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status: 200 });
    });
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

    // Retry succeeds -> sends BYTE-IDENTICAL payload and Idempotency-Key (deterministic unsubscribe token!).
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

    expect(calls).toHaveLength(4);
    const [failedAttempt, mentionCall, reviewCall, digestCall] = calls;
    expect(mentionCall?.headers.get('Idempotency-Key')).toBe(
      failedAttempt?.headers.get('Idempotency-Key'),
    );
    expect(mentionCall?.rawBody).toBe(failedAttempt?.rawBody);
    expect(mentionCall?.body.subject).toBe('[Alpha] You were mentioned on a task');
    expect(mentionCall?.body.text).toContain(
      'https://dk.nucleate.app/alpha/task/demo-alpha-task-1',
    );
    expect(reviewCall?.body.subject).toBe('[Alpha] Update on your task review');
    expect(digestCall?.body.subject).toContain('[Alpha] Weekly digest');
    expect(digestCall?.body.text).toContain('https://dk.nucleate.app/alpha/board');
    expect(digestCall?.body.text).toContain('- Welcome — Alma');
    expect(await outboxRows()).toEqual([]);

    // Unsubscribe link from the production email matches the stored stop_hash and works via POST /api/unsubscribe!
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

  it('5 & 6. release notes fail closed when disabled, roll back on failure, batch multi-recipient blasts, and send maintainer feedback handoffs', async () => {
    const { calls, spy } = mockResendFetch();
    const where = prodEnv();
    vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-17T10:00:00Z'));

    // Sign in as alpha.lead, alpha.member1, and alpha.member2 locally to obtain session cookies.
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
    const member1Cookie = await signInCookie('alpha.member1');
    const member2Cookie = await signInCookie('alpha.member2');

    // Member1 & member2 opt into release notes.
    for (const cookie of [member1Cookie, member2Cookie]) {
      expect(
        (
          await ask(
            '/api/c/alpha/releases/preference',
            {
              method: 'PUT',
              headers: { Origin: productionOrigin, Cookie: cookie, ...jsonHeader },
              body: JSON.stringify({ optedIn: true }),
            },
            where,
            productionOrigin,
          )
        ).status,
      ).toBe(200);
    }

    // Disabled environment returns 404 BEFORE recording release_note_sends.
    const disabledSend = await ask(
      '/api/c/alpha/releases/1.3.0/send',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
        body: JSON.stringify({ previewed: true }),
      },
      prodEnv({ RESEND_API_KEY: '' }),
      productionOrigin,
    );
    expect(disabledSend.status).toBe(404);
    expect(calls).toHaveLength(0);

    // When Resend rejects (0 delivered), returns 502 AND rolls back release_note_sends so retry succeeds.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    spy.mockResolvedValueOnce(new Response('rejected', { status: 422 }));
    const failedRelease = await ask(
      '/api/c/alpha/releases/1.3.0/send',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
        body: JSON.stringify({ previewed: true }),
      },
      where,
      productionOrigin,
    );
    expect(failedRelease.status).toBe(502);

    // Retrying succeeds via Resend Batch API (2 opted-in recipients -> POST /emails/batch).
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
    expect(await sentRelease.json()).toMatchObject({ deliveredCount: 2 });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(resendBatchEndpoint);
    expect(calls[0]?.headers.get('Idempotency-Key')).toBe('release-notes:demo-alpha:1.3.0');
    expect(calls[0]?.batchBody.map((item) => item.to[0]).sort()).toEqual([
      'alpha.member1@nucleate.test',
      'alpha.member2@nucleate.test',
    ]);
    expect(calls[0]?.batchBody[0]?.text).toContain('https://dk.nucleate.app/alpha/whats-new');

    // Maintainer feedback handoff sends to MAINTAINER_EMAIL in production without leaking anonymous sender.
    const submitFeedback = await ask(
      '/api/c/alpha/feedback',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: member1Cookie, ...jsonHeader },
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
        headers: { Origin: productionOrigin, Cookie: member1Cookie, ...jsonHeader },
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

  it('7. ChapterStore.#flushMaintainerFeedback delivers via Resend in production mode on DO alarm retry, respects retryAt, and confirms delivery', async () => {
    let nextStatuses: number[] = [503, 503, 503];
    const { calls } = mockResendFetch(() => {
      const status = nextStatuses.shift() ?? 200;
      if (status >= 500) {
        return new Response('temporarily unavailable', {
          status,
          headers: { 'Retry-After': '0' },
        });
      }
      return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status });
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const where = prodEnv();
    const startAt = Date.parse('2037-03-26T10:00:00Z');
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt));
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
    const member1Cookie = await signInCookie('alpha.member1');

    const submitFeedback = await ask(
      '/api/c/alpha/feedback',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: member1Cookie, ...jsonHeader },
        body: JSON.stringify({
          clientId: crypto.randomUUID(),
          kind: 'problem',
          body: 'Alarm retry should deliver maintainer feedback via Resend.',
          page: '/alpha/board',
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
    expect(feedbackId).toBeTruthy();

    const alphaStub = env.CHAPTER.getByName('demo-alpha');
    const readDoState = () =>
      runInDurableObject(alphaStub, async (_, { storage }) => {
        const row = storage.sql
          .exec<{
            passed_to_maintainers_at: number | null;
            maintainer_delivered_at: number | null;
          }>(
            'SELECT passed_to_maintainers_at, maintainer_delivered_at FROM feedback WHERE id = ?',
            feedbackId,
          )
          .one();
        return {
          passedAt: row.passed_to_maintainers_at,
          deliveredAt: row.maintainer_delivered_at,
          alarm: await storage.getAlarm(),
          retry: storage.kv.get<{ attempts: number; retryAt: number }>(
            `feedback.maintainerRetry:${feedbackId}`,
          ),
          legacy: storage.kv.get('feedback.maintainerRetry'),
        };
      });

    const baselineAlarm = (await readDoState()).alarm;

    // 1. Inline POST /pass hits transient 503s: passedToMaintainersAt is saved, maintainerDeliveredAt stays null, and +60s alarm is armed.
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
    expect(calls).toHaveLength(3);
    expect(await readDoState()).toEqual({
      passedAt: startAt,
      deliveredAt: null,
      alarm: startAt + 60_000,
      retry: { attempts: 0, retryAt: startAt + 60_000 },
      legacy: undefined,
    });
    expect(await outboxRows()).toEqual([]);

    const runProdAlarmAt = async (momentMs: number) => {
      vi.spyOn(clock, 'now').mockReturnValue(new Date(momentMs));
      await runInDurableObject(alphaStub, async (instance) => {
        const holder = instance as unknown as { env: Env };
        const originalEnv = holder.env;
        holder.env = where;
        try {
          await instance.alarm();
        } finally {
          holder.env = originalEnv;
        }
      });
    };

    // 2. An unrelated alarm firing BEFORE retry.retryAt (+30s) must NOT flush or call Resend early.
    nextStatuses = [200];
    await runProdAlarmAt(startAt + 30_000);
    expect(calls).toHaveLength(3);
    expect(await readDoState()).toEqual({
      passedAt: startAt,
      deliveredAt: null,
      alarm: startAt + 60_000,
      retry: { attempts: 0, retryAt: startAt + 60_000 },
      legacy: undefined,
    });

    // 3. Alarm firing AT retry.retryAt (+60s) makes a single Resend attempt (maxAttempts: 1); on 503 it backs off without confirming.
    nextStatuses = [503];
    await runProdAlarmAt(startAt + 60_000);
    expect(calls).toHaveLength(4);
    expect(await readDoState()).toEqual({
      passedAt: startAt,
      deliveredAt: null,
      alarm: startAt + 120_000,
      retry: { attempts: 1, retryAt: startAt + 120_000 },
      legacy: undefined,
    });

    // 4. Alarm firing AT next retry.retryAt (+120s) succeeds via Resend, confirms maintainerDeliveredAt, clears retry KV, and restores baseline alarm.
    nextStatuses = [200];
    await runProdAlarmAt(startAt + 120_000);
    expect(calls).toHaveLength(5);
    const deliveredCall = calls[4];
    expect(deliveredCall?.url).toBe(resendEndpoint);
    expect(deliveredCall?.headers.get('Idempotency-Key')).toBe(`maintainer-feedback:${feedbackId}`);
    expect(deliveredCall?.body.to).toEqual([maintainerEmail]);
    expect(deliveredCall?.body.subject).toBe('[nucleate.app feedback] Problem passed from Alpha');
    expect(deliveredCall?.body.text).toContain(
      'Alarm retry should deliver maintainer feedback via Resend.',
    );
    expect(deliveredCall?.body.text).toContain('Sender: Anonymous (name not shared)');
    expect(deliveredCall?.body.text).toContain('https://dk.nucleate.app/alpha/feedback');
    expect(deliveredCall?.body.text).not.toContain('Alma');
    expect(await readDoState()).toEqual({
      passedAt: startAt,
      deliveredAt: startAt + 120_000,
      alarm: baselineAlarm,
      retry: undefined,
      legacy: undefined,
    });
    expect(await outboxRows()).toEqual([]);

    // 5. Passing again after alarm confirmation is a no-op and never sends a duplicate Resend email.
    const repass = await ask(
      `/api/c/alpha/feedback/${feedbackId}/pass`,
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
        body: JSON.stringify({}),
      },
      where,
      productionOrigin,
    );
    expect(repass.status).toBe(200);
    expect(calls).toHaveLength(5);
  });

  it('8. skipped maintainer feedback (MAINTAINER_EMAIL unset) is never retroactively blasted when MAINTAINER_EMAIL is later configured', async () => {
    const { calls } = mockResendFetch();
    const startAt = Date.parse('2037-03-26T10:00:00Z');
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt));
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
    const member1Cookie = await signInCookie('alpha.member1');
    const alphaStub = env.CHAPTER.getByName('demo-alpha');
    const withoutMaintainer = prodEnv({ MAINTAINER_EMAIL: undefined });
    const withMaintainer = prodEnv();

    const submitItem = async (body: string, runEnv: Env) => {
      const res = await ask(
        '/api/c/alpha/feedback',
        {
          method: 'POST',
          headers: { Origin: productionOrigin, Cookie: member1Cookie, ...jsonHeader },
          body: JSON.stringify({
            clientId: crypto.randomUUID(),
            kind: 'idea',
            body,
            page: '/alpha/home',
            appVersion: '0.1.0',
            shareNameWithMaintainers: false,
          }),
        },
        runEnv,
        productionOrigin,
      );
      expect(res.status).toBe(200);
      const { items } = await res.json<{ items: { id: string; body: string }[] }>();
      const created = items.find((item) => item.body === body);
      if (!created) throw new Error(`Expected feedback item: ${body}`);
      return created.id;
    };

    const readState = (id: string) =>
      runInDurableObject(alphaStub, async (_, { storage }) => {
        const row = storage.sql
          .exec<{ maintainer_delivered_at: number | null }>(
            'SELECT maintainer_delivered_at FROM feedback WHERE id = ?',
            id,
          )
          .one();
        return {
          deliveredAt: row.maintainer_delivered_at,
          alarm: await storage.getAlarm(),
          retry: storage.kv.get<{ attempts: number; retryAt: number }>(
            `feedback.maintainerRetry:${id}`,
          ),
        };
      });

    const baselineAlarm = await runInDurableObject(alphaStub, (_, { storage }) =>
      storage.getAlarm(),
    );

    // 1. Item A is passed while MAINTAINER_EMAIL is unset ('skipped'): no email sent, no retry armed, alarm stays at baseline.
    const itemA = await submitItem('Historical item before MAINTAINER_EMAIL', withoutMaintainer);
    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${itemA}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          withoutMaintainer,
          productionOrigin,
        )
      ).status,
    ).toBe(200);
    expect(calls).toHaveLength(0);
    expect(await readState(itemA)).toEqual({
      deliveredAt: null,
      alarm: baselineAlarm,
      retry: undefined,
    });

    // 2. Later MAINTAINER_EMAIL is configured and item B is passed: ONLY item B is emailed, and alarm returns to baseline (not held for item A).
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt + 300_000));
    const itemB = await submitItem('New item after MAINTAINER_EMAIL', withMaintainer);
    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${itemB}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          withMaintainer,
          productionOrigin,
        )
      ).status,
    ).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.headers.get('Idempotency-Key')).toBe(`maintainer-feedback:${itemB}`);
    expect(await readState(itemB)).toEqual({
      deliveredAt: startAt + 300_000,
      alarm: baselineAlarm,
      retry: undefined,
    });

    // 3. Subsequent DO alarm wakes with MAINTAINER_EMAIL configured must NOT retroactively email item A.
    for (const offset of [360_000, 420_000]) {
      vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt + offset));
      await runInDurableObject(alphaStub, async (instance) => {
        const holder = instance as unknown as { env: Env };
        const originalEnv = holder.env;
        holder.env = withMaintainer;
        try {
          await instance.alarm();
        } finally {
          holder.env = originalEnv;
        }
      });
    }
    expect(calls).toHaveLength(1);
    expect(await readState(itemA)).toEqual({
      deliveredAt: null,
      alarm: baselineAlarm,
      retry: undefined,
    });
  });

  it('9. permanent 422 on item A does not head-of-line block or cancel transient 503 alarm retry for item B', async () => {
    const statusByKey = new Map<string, number[]>();
    const { calls } = mockResendFetch((call) => {
      const key = call.headers.get('Idempotency-Key') ?? '';
      const queue = statusByKey.get(key) ?? [200];
      const status = queue.shift() ?? 200;
      statusByKey.set(key, queue);
      if (status >= 400) {
        return new Response(JSON.stringify({ message: `status ${status}` }), {
          status,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
        });
      }
      return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status: 200 });
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const where = prodEnv();
    const startAt = Date.parse('2037-03-26T10:00:00Z');
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt));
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
    const member1Cookie = await signInCookie('alpha.member1');
    const alphaStub = env.CHAPTER.getByName('demo-alpha');

    const submitItem = async (body: string) => {
      const res = await ask(
        '/api/c/alpha/feedback',
        {
          method: 'POST',
          headers: { Origin: productionOrigin, Cookie: member1Cookie, ...jsonHeader },
          body: JSON.stringify({
            clientId: crypto.randomUUID(),
            kind: 'problem',
            body,
            page: '/alpha/board',
            appVersion: '0.1.0',
            shareNameWithMaintainers: false,
          }),
        },
        where,
        productionOrigin,
      );
      expect(res.status).toBe(200);
      const { items } = await res.json<{ items: { id: string; body: string }[] }>();
      const created = items.find((item) => item.body === body);
      if (!created) throw new Error(`Expected feedback item: ${body}`);
      return created.id;
    };

    const readState = (id: string) =>
      runInDurableObject(alphaStub, async (_, { storage }) => {
        const row = storage.sql
          .exec<{ maintainer_delivered_at: number | null }>(
            'SELECT maintainer_delivered_at FROM feedback WHERE id = ?',
            id,
          )
          .one();
        return {
          deliveredAt: row.maintainer_delivered_at,
          alarm: await storage.getAlarm(),
          retry: storage.kv.get<{ attempts: number; retryAt: number }>(
            `feedback.maintainerRetry:${id}`,
          ),
        };
      });

    const runProdAlarmAt = async (momentMs: number) => {
      vi.spyOn(clock, 'now').mockReturnValue(new Date(momentMs));
      await runInDurableObject(alphaStub, async (instance) => {
        const holder = instance as unknown as { env: Env };
        const originalEnv = holder.env;
        holder.env = where;
        try {
          await instance.alarm();
        } finally {
          holder.env = originalEnv;
        }
      });
    };

    const baselineAlarm = await runInDurableObject(alphaStub, (_, { storage }) =>
      storage.getAlarm(),
    );

    // Queue BOTH item A (older) and item B (newer) with inline 503s so A sits ahead of B in the queue.
    const itemA = await submitItem('Item A permanently rejected on alarm');
    const itemB = await submitItem('Item B transiently fails then succeeds');
    statusByKey.set(`maintainer-feedback:${itemA}`, [503, 503, 503, 422]);
    statusByKey.set(`maintainer-feedback:${itemB}`, [503, 503, 503, 503, 200]);

    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${itemA}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          where,
          productionOrigin,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${itemB}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          where,
          productionOrigin,
        )
      ).status,
    ).toBe(200);

    // First alarm (+60s): item A gets permanent 422 (settled/dropped); item B is NOT blocked and backs off to +120s.
    await runProdAlarmAt(startAt + 60_000);
    expect(await readState(itemA)).toEqual({
      deliveredAt: null,
      alarm: startAt + 120_000,
      retry: undefined,
    });
    expect(await readState(itemB)).toEqual({
      deliveredAt: null,
      alarm: startAt + 120_000,
      retry: { attempts: 1, retryAt: startAt + 120_000 },
    });

    // Second alarm (+120s): Resend recovers; ONLY item B is attempted and delivered; item A is never retried again.
    const callsBeforeRecovery = calls.length;
    await runProdAlarmAt(startAt + 120_000);
    const recoveryCalls = calls.slice(callsBeforeRecovery);
    expect(recoveryCalls.map((c) => c.headers.get('Idempotency-Key'))).toEqual([
      `maintainer-feedback:${itemB}`,
    ]);
    expect(await readState(itemB)).toEqual({
      deliveredAt: startAt + 120_000,
      alarm: baselineAlarm,
      retry: undefined,
    });
    expect(await readState(itemA)).toEqual({
      deliveredAt: null,
      alarm: baselineAlarm,
      retry: undefined,
    });
  });

  it('10. passing item B with skipped or permanent 422 does not cancel item A’s pending 503 alarm retry', async () => {
    const statusByKey = new Map<string, number[]>();
    const { calls } = mockResendFetch((call) => {
      const key = call.headers.get('Idempotency-Key') ?? '';
      const queue = statusByKey.get(key) ?? [200];
      const status = queue.shift() ?? 200;
      statusByKey.set(key, queue);
      if (status >= 400) {
        return new Response(JSON.stringify({ message: `status ${status}` }), {
          status,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
        });
      }
      return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status: 200 });
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const where = prodEnv();
    const withoutMaintainer = prodEnv({ MAINTAINER_EMAIL: undefined });
    const startAt = Date.parse('2037-03-26T10:00:00Z');
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt));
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
    const member1Cookie = await signInCookie('alpha.member1');
    const alphaStub = env.CHAPTER.getByName('demo-alpha');

    const submitItem = async (body: string) => {
      const res = await ask(
        '/api/c/alpha/feedback',
        {
          method: 'POST',
          headers: { Origin: productionOrigin, Cookie: member1Cookie, ...jsonHeader },
          body: JSON.stringify({
            clientId: crypto.randomUUID(),
            kind: 'idea',
            body,
            page: '/alpha/home',
            appVersion: '0.1.0',
            shareNameWithMaintainers: false,
          }),
        },
        where,
        productionOrigin,
      );
      expect(res.status).toBe(200);
      const { items } = await res.json<{ items: { id: string; body: string }[] }>();
      const created = items.find((item) => item.body === body);
      if (!created) throw new Error(`Expected feedback item: ${body}`);
      return created.id;
    };

    const readState = (id: string) =>
      runInDurableObject(alphaStub, async (_, { storage }) => {
        const row = storage.sql
          .exec<{ maintainer_delivered_at: number | null }>(
            'SELECT maintainer_delivered_at FROM feedback WHERE id = ?',
            id,
          )
          .one();
        return {
          deliveredAt: row.maintainer_delivered_at,
          alarm: await storage.getAlarm(),
          retry: storage.kv.get<{ attempts: number; retryAt: number }>(
            `feedback.maintainerRetry:${id}`,
          ),
        };
      });

    const baselineAlarm = await runInDurableObject(alphaStub, (_, { storage }) =>
      storage.getAlarm(),
    );

    const itemA = await submitItem('Item A waiting for 503 retry');
    const itemSkipped = await submitItem('Item B skipped while MAINTAINER_EMAIL unset');
    const item422 = await submitItem('Item C rejected with permanent 422');
    statusByKey.set(`maintainer-feedback:${itemA}`, [503, 503, 503, 200]);
    statusByKey.set(`maintainer-feedback:${item422}`, [422]);

    // 1. Item A fails inline with 503 -> alarm armed for startAt + 60s.
    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${itemA}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          where,
          productionOrigin,
        )
      ).status,
    ).toBe(200);
    expect(await readState(itemA)).toEqual({
      deliveredAt: null,
      alarm: startAt + 60_000,
      retry: { attempts: 0, retryAt: startAt + 60_000 },
    });

    // 2. Passing itemSkipped ('skipped') at +10s leaves item A's retry and alarm untouched.
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt + 10_000));
    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${itemSkipped}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          withoutMaintainer,
          productionOrigin,
        )
      ).status,
    ).toBe(200);
    expect(await readState(itemSkipped)).toEqual({
      deliveredAt: null,
      alarm: startAt + 60_000,
      retry: undefined,
    });
    expect(await readState(itemA)).toEqual({
      deliveredAt: null,
      alarm: startAt + 60_000,
      retry: { attempts: 0, retryAt: startAt + 60_000 },
    });

    // 3. Passing item422 (permanent 422) at +20s also leaves item A's retry and alarm untouched.
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt + 20_000));
    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${item422}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          where,
          productionOrigin,
        )
      ).status,
    ).toBe(200);
    expect(await readState(item422)).toEqual({
      deliveredAt: null,
      alarm: startAt + 60_000,
      retry: undefined,
    });
    expect(await readState(itemA)).toEqual({
      deliveredAt: null,
      alarm: startAt + 60_000,
      retry: { attempts: 0, retryAt: startAt + 60_000 },
    });

    // 4. At +60s, alarm fires and delivers ONLY item A, restoring baseline alarm.
    const callsBeforeAlarm = calls.length;
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt + 60_000));
    await runInDurableObject(alphaStub, async (instance) => {
      const holder = instance as unknown as { env: Env };
      const originalEnv = holder.env;
      holder.env = where;
      try {
        await instance.alarm();
      } finally {
        holder.env = originalEnv;
      }
    });
    expect(calls.slice(callsBeforeAlarm).map((c) => c.headers.get('Idempotency-Key'))).toEqual([
      `maintainer-feedback:${itemA}`,
    ]);
    expect(await readState(itemA)).toEqual({
      deliveredAt: startAt + 60_000,
      alarm: baselineAlarm,
      retry: undefined,
    });
  });

  it('11. inline pass and DO alarm retry send byte-identical payloads using the chapter’s kept display name under Idempotency-Key', async () => {
    const nextStatuses: number[] = [503, 503, 503, 200];
    const { calls } = mockResendFetch(() => {
      const status = nextStatuses.shift() ?? 200;
      if (status >= 500) {
        return new Response('temporarily unavailable', {
          status,
          headers: { 'Retry-After': '0' },
        });
      }
      return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status });
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const where = prodEnv();
    const startAt = Date.parse('2037-03-26T10:00:00Z');
    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt));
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
    const member1Cookie = await signInCookie('alpha.member1');
    const alphaStub = env.CHAPTER.getByName('demo-alpha');

    // Diverge chapter DO settings display name from the directory chapter name (e.g. pending directory sync).
    const renamed = await alphaStub.changeSettings(
      'demo-alpha.lead',
      { name: 'Alpha Renamed' },
      'Alpha',
      new Date(startAt),
    );
    expect(renamed).toBeDefined();

    const submitRes = await ask(
      '/api/c/alpha/feedback',
      {
        method: 'POST',
        headers: { Origin: productionOrigin, Cookie: member1Cookie, ...jsonHeader },
        body: JSON.stringify({
          clientId: crypto.randomUUID(),
          kind: 'problem',
          body: 'Display name must match across inline and alarm retries.',
          page: '/alpha/settings',
          appVersion: '0.1.0',
          shareNameWithMaintainers: false,
        }),
      },
      where,
      productionOrigin,
    );
    expect(submitRes.status).toBe(200);
    const { items } = await submitRes.json<{ items: { id: string }[] }>();
    const feedbackId = items[0]?.id ?? '';

    expect(
      (
        await ask(
          `/api/c/alpha/feedback/${feedbackId}/pass`,
          {
            method: 'POST',
            headers: { Origin: productionOrigin, Cookie: leadCookie, ...jsonHeader },
            body: JSON.stringify({}),
          },
          where,
          productionOrigin,
        )
      ).status,
    ).toBe(200);
    expect(calls).toHaveLength(3);

    vi.spyOn(clock, 'now').mockReturnValue(new Date(startAt + 60_000));
    await runInDurableObject(alphaStub, async (instance) => {
      const holder = instance as unknown as { env: Env };
      const originalEnv = holder.env;
      holder.env = where;
      try {
        await instance.alarm();
      } finally {
        holder.env = originalEnv;
      }
    });
    expect(calls).toHaveLength(4);
    const inlineAttempt = calls[0];
    const alarmAttempt = calls[3];
    expect(inlineAttempt?.body.subject).toBe(
      '[nucleate.app feedback] Problem passed from Alpha Renamed',
    );
    expect(alarmAttempt?.headers.get('Idempotency-Key')).toBe(
      inlineAttempt?.headers.get('Idempotency-Key'),
    );
    expect(alarmAttempt?.rawBody).toBe(inlineAttempt?.rawBody);
  });
});
