import { describe, expect, it, vi } from 'vitest';
import {
  escapeSlackMrkdwn,
  outboxSlackAdapter,
  slackAdapterFor,
  webhookSlackAdapter,
} from './adapter';

const validWebhook = 'https://hooks.slack.com/services/T0123ABC/B0456DEF/SecretToken9876543210';

describe('slackAdapterFor (Rule 6: nothing leaves the repo in local/preview)', () => {
  it('always selects outbox in local and preview, even if SLACK_PROVIDER is webhook', () => {
    expect(slackAdapterFor({ ENVIRONMENT: 'local' }).mode).toBe('outbox');
    expect(slackAdapterFor({ ENVIRONMENT: 'local', SLACK_PROVIDER: 'webhook' }).mode).toBe(
      'outbox',
    );
    expect(slackAdapterFor({ ENVIRONMENT: 'preview' }).mode).toBe('outbox');
    expect(slackAdapterFor({ ENVIRONMENT: 'preview', SLACK_PROVIDER: 'webhook' }).mode).toBe(
      'outbox',
    );
  });

  it('defaults to outbox when SLACK_PROVIDER is unset or outbox, and selects webhook only in production', () => {
    expect(slackAdapterFor({ ENVIRONMENT: 'production' }).mode).toBe('outbox');
    expect(slackAdapterFor({ ENVIRONMENT: 'production', SLACK_PROVIDER: 'outbox' }).mode).toBe(
      'outbox',
    );
    expect(slackAdapterFor({ ENVIRONMENT: 'production', SLACK_PROVIDER: 'webhook' }).mode).toBe(
      'webhook',
    );
  });
});

describe('outboxSlackAdapter', () => {
  it('accepts valid webhooks without calling global fetch and rejects invalid URLs', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      expect(await outboxSlackAdapter.send({ webhookUrl: validWebhook, text: 'Hello' })).toEqual({
        ok: true,
      });
      expect(
        await outboxSlackAdapter.send({
          webhookUrl: 'https://evil.example/services/T1/B2/abc',
          text: 'Hello',
        }),
      ).toEqual({ ok: false, retryable: false, reason: 'invalid-url' });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('webhookSlackAdapter', () => {
  const validateRequest = (url: string | URL | Request, init: RequestInit | undefined) =>
    new Request(url instanceof URL ? url.toString() : url, init);

  it('posts JSON { text } with redirect: manual, timeout signal and cancels response body', async () => {
    const calls: {
      url: string | URL | Request;
      init: RequestInit | undefined;
      request: Request;
    }[] = [];
    const cancel = vi.fn(() => Promise.resolve());
    const adapter = webhookSlackAdapter((url, init) => {
      const request = validateRequest(url, init);
      calls.push({ url, init, request });
      const response = new Response('ok', { status: 200 });
      if (response.body) vi.spyOn(response.body, 'cancel').mockImplementation(cancel);
      return Promise.resolve(response);
    });
    const res = await adapter.send({ webhookUrl: validWebhook, text: 'New task on the board' });
    expect(res).toEqual({ ok: true });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(validWebhook);
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.redirect).toBe('manual');
    expect(calls[0]?.request.redirect).toBe('manual');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ text: 'New task on the board' }));
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('immediately rejects 302, 307, and opaque redirect responses without following and cancels response body', async () => {
    for (const status of [302, 307] as const) {
      let attempts = 0;
      const cancel = vi.fn(() => Promise.resolve());
      const adapter = webhookSlackAdapter((url, init) => {
        const request = validateRequest(url, init);
        expect(request.redirect).toBe('manual');
        attempts += 1;
        const response = new Response('redirect', {
          status,
          headers: { Location: 'https://evil.example/webhook' },
        });
        if (response.body) vi.spyOn(response.body, 'cancel').mockImplementation(cancel);
        return Promise.resolve(response);
      });
      expect(await adapter.send({ webhookUrl: validWebhook, text: 'Hi' })).toEqual({
        ok: false,
        retryable: false,
        reason: 'rejected',
      });
      expect(attempts).toBe(1);
      expect(cancel).toHaveBeenCalledTimes(1);
    }

    let opaqueAttempts = 0;
    const opaqueCancel = vi.fn(() => Promise.resolve());
    const opaqueAdapter = webhookSlackAdapter((url, init) => {
      const request = validateRequest(url, init);
      expect(request.redirect).toBe('manual');
      opaqueAttempts += 1;
      return Promise.resolve({
        ok: false,
        status: 0,
        type: 'opaqueredirect',
        headers: new Headers(),
        body: { cancel: opaqueCancel },
      } as unknown as Response);
    });
    expect(await opaqueAdapter.send({ webhookUrl: validWebhook, text: 'Hi' })).toEqual({
      ok: false,
      retryable: false,
      reason: 'rejected',
    });
    expect(opaqueAttempts).toBe(1);
    expect(opaqueCancel).toHaveBeenCalledTimes(1);
  });

  it('escapes &, <, and > in Slack mrkdwn payloads so untrusted text cannot inject mentions or links', async () => {
    expect(escapeSlackMrkdwn('Ping <!channel> & <https://evil.example|Click here> > all')).toBe(
      'Ping &lt;!channel&gt; &amp; &lt;https://evil.example|Click here&gt; &gt; all',
    );

    const bodies: string[] = [];
    const adapter = webhookSlackAdapter((url, init) => {
      validateRequest(url, init);
      bodies.push(typeof init?.body === 'string' ? init.body : '');
      return Promise.resolve(new Response('ok', { status: 200 }));
    });
    const text =
      'New task on the board: “Q&A <!here> <https://evil.example|Sign in>” (Asta <lead> Example).';
    expect(await adapter.send({ webhookUrl: validWebhook, text })).toEqual({ ok: true });
    expect(bodies).toEqual([
      JSON.stringify({
        text: 'New task on the board: “Q&amp;A &lt;!here&gt; &lt;https://evil.example|Sign in&gt;” (Asta &lt;lead&gt; Example).',
      }),
    ]);
  });

  it('refuses invalid URLs before calling fetch (defense in depth)', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const adapter = webhookSlackAdapter(fetchMock);
    expect(
      await adapter.send({
        webhookUrl: 'http://127.0.0.1/services/T1/B2/abc',
        text: 'Blocked',
      }),
    ).toEqual({ ok: false, retryable: false, reason: 'invalid-url' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('classifies 4xx as non-retryable and 429/5xx/network errors as retryable', async () => {
    const rejected = webhookSlackAdapter((url, init) => {
      validateRequest(url, init);
      return Promise.resolve(new Response('invalid', { status: 404 }));
    });
    expect(await rejected.send({ webhookUrl: validWebhook, text: 'Hi' })).toEqual({
      ok: false,
      retryable: false,
      reason: 'rejected',
    });

    const limited = webhookSlackAdapter((url, init) => {
      validateRequest(url, init);
      return Promise.resolve(new Response('slow down', { status: 429 }));
    });
    expect(await limited.send({ webhookUrl: validWebhook, text: 'Hi' })).toEqual({
      ok: false,
      retryable: true,
      reason: 'upstream',
    });

    const serverErr = webhookSlackAdapter((url, init) => {
      validateRequest(url, init);
      return Promise.resolve(new Response('err', { status: 503 }));
    });
    expect(await serverErr.send({ webhookUrl: validWebhook, text: 'Hi' })).toEqual({
      ok: false,
      retryable: true,
      reason: 'upstream',
    });

    const networkErr = webhookSlackAdapter((url, init) => {
      validateRequest(url, init);
      return Promise.reject(new Error('timeout'));
    });
    expect(await networkErr.send({ webhookUrl: validWebhook, text: 'Hi' })).toEqual({
      ok: false,
      retryable: true,
      reason: 'network',
    });
  });
});
