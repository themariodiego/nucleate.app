/** Resend single transactional email API endpoint. */
export const resendEndpoint = 'https://api.resend.com/emails';

/** Resend batch email API endpoint (up to 100 emails per request). */
export const resendBatchEndpoint = 'https://api.resend.com/emails/batch';

/** Maximum number of emails Resend accepts in a single `/emails/batch` call. */
export const resendBatchMaxSize = 100;

/** Timeout applied to each outbound Resend HTTP POST request in production. */
export const resendTimeoutMs = 10_000;

/** Cap per-retry delay so Worker requests stay well within HTTP execution budgets. */
const maxRetryDelayMs = 2_000;

/** Default spacing between sequential batch chunks (>100 emails) to respect Resend's 2 req/s limit. */
const interChunkDelayMs = 550;

export interface ResendEmailPayload {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey?: string;
}

export type EmailDeliveryResult =
  | { ok: true; id?: string }
  | {
      ok: false;
      retryable: boolean;
      status?: number;
      reason: 'misconfigured' | 'upstream' | 'rejected' | 'network';
    };

export interface BatchEmailDeliveryResult {
  deliveredIndexes: number[];
  failedIndexes: number[];
  firstFailure?: Extract<EmailDeliveryResult, { ok: false }>;
}

export interface ResendOptions {
  fetch?: typeof fetch;
  /** Maximum attempts per HTTP request on retryable 429/5xx/network failures (default 3). */
  maxAttempts?: number;
  /** Injectable delay function for deterministic tests. */
  sleep?: (ms: number) => Promise<void>;
}

export interface EmailAdapter {
  readonly mode: 'outbox' | 'resend';
  send(payload: ResendEmailPayload): Promise<EmailDeliveryResult>;
  sendBatch(
    payloads: readonly ResendEmailPayload[],
    idempotencyKey?: string,
  ): Promise<BatchEmailDeliveryResult>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Parses an HTTP Retry-After header (seconds or HTTP date) into bounded milliseconds. */
function retryAfterMs(header: string | null, attempt: number): number {
  const fallback = Math.min(500 * 2 ** (attempt - 1), maxRetryDelayMs);
  if (!header) return fallback;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Math.min(Math.max(seconds * 1000, 0), maxRetryDelayMs);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(dateMs - Date.now(), 0), maxRetryDelayMs);
  }
  return fallback;
}

async function postResend(
  fetchFn: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  maxAttempts: number,
  url: string,
  apiKey: string,
  body: unknown,
  idempotencyKey?: string,
): Promise<{ ok: true; data: unknown } | Extract<EmailDeliveryResult, { ok: false }>> {
  const attempts = Math.max(1, maxAttempts);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const serialized = JSON.stringify(body);

  let lastFailure: Extract<EmailDeliveryResult, { ok: false }> = {
    ok: false,
    retryable: true,
    reason: 'network',
  };

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers,
        body: serialized,
        redirect: 'manual',
        signal: AbortSignal.timeout(resendTimeoutMs),
      });
      if (response.ok) {
        let data: unknown;
        try {
          data = await response.json();
        } catch {
          // 2xx with empty or non-JSON body still counts as delivered.
        }
        return { ok: true, data };
      }
      const retryHeader = response.headers.get('Retry-After');
      // Always discard upstream error bodies without logging them (they may echo recipient info).
      await response.body?.cancel();
      const responseType: string = response.type;
      if (responseType === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        return { ok: false, retryable: false, status: response.status, reason: 'rejected' };
      }
      if (response.status === 429 || response.status >= 500) {
        lastFailure = { ok: false, retryable: true, status: response.status, reason: 'upstream' };
        if (attempt < attempts) {
          await sleep(retryAfterMs(retryHeader, attempt));
          continue;
        }
        return lastFailure;
      }
      return { ok: false, retryable: false, status: response.status, reason: 'rejected' };
    } catch {
      lastFailure = { ok: false, retryable: true, reason: 'network' };
      if (attempt < attempts) {
        await sleep(retryAfterMs(null, attempt));
        continue;
      }
      return lastFailure;
    }
  }
  return lastFailure;
}

/**
 * Production Resend email delivery adapter supporting both single (`POST /emails`) and batch
 * (`POST /emails/batch`, chunked at <= 100 emails) endpoints with bounded 429/5xx retries.
 * Never logs API keys, recipient addresses, tokens, or upstream response bodies.
 */
export function resendEmailAdapter(
  apiKey: string,
  fetchOrOptions?: typeof fetch | ResendOptions,
): EmailAdapter {
  const options: ResendOptions =
    typeof fetchOrOptions === 'function' ? { fetch: fetchOrOptions } : (fetchOrOptions ?? {});
  const fetchFn = options.fetch ?? fetch;
  const maxAttempts = options.maxAttempts ?? 3;
  const sleep = options.sleep ?? defaultSleep;

  return {
    mode: 'resend',
    async send(payload) {
      const key = apiKey.trim();
      const from = payload.from.trim();
      const to = payload.to.trim();
      if (!key || !from || !to) {
        return { ok: false, retryable: false, reason: 'misconfigured' };
      }
      const outcome = await postResend(
        fetchFn,
        sleep,
        maxAttempts,
        resendEndpoint,
        key,
        {
          from,
          to: [to],
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        },
        payload.idempotencyKey,
      );
      if (!outcome.ok) return outcome;
      if (typeof outcome.data === 'object' && outcome.data !== null && 'id' in outcome.data) {
        const rawId = outcome.data.id;
        if (typeof rawId === 'string') return { ok: true, id: rawId };
      }
      return { ok: true };
    },
    async sendBatch(payloads, idempotencyKey) {
      if (payloads.length === 0) return { deliveredIndexes: [], failedIndexes: [] };
      const key = apiKey.trim();
      if (!key) {
        return {
          deliveredIndexes: [],
          failedIndexes: payloads.map((_, idx) => idx),
          firstFailure: { ok: false, retryable: false, reason: 'misconfigured' },
        };
      }
      const deliveredIndexes: number[] = [];
      const failedIndexes: number[] = [];
      let firstFailure: Extract<EmailDeliveryResult, { ok: false }> | undefined;

      const totalChunks = Math.ceil(payloads.length / resendBatchMaxSize);
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        if (chunkIndex > 0) await sleep(interChunkDelayMs);
        const start = chunkIndex * resendBatchMaxSize;
        const slice = payloads.slice(start, start + resendBatchMaxSize);
        const validItems: { originalIndex: number; body: Record<string, unknown> }[] = [];
        for (let offset = 0; offset < slice.length; offset++) {
          const item = slice[offset];
          if (!item) continue;
          const from = item.from.trim();
          const to = item.to.trim();
          if (!from || !to) {
            failedIndexes.push(start + offset);
            firstFailure ??= { ok: false, retryable: false, reason: 'misconfigured' };
            continue;
          }
          validItems.push({
            originalIndex: start + offset,
            body: {
              from,
              to: [to],
              subject: item.subject,
              text: item.text,
              html: item.html,
            },
          });
        }
        if (validItems.length === 0) continue;
        const chunkKey = idempotencyKey
          ? totalChunks === 1
            ? idempotencyKey
            : `${idempotencyKey}:${chunkIndex}`
          : undefined;
        const outcome = await postResend(
          fetchFn,
          sleep,
          maxAttempts,
          resendBatchEndpoint,
          key,
          validItems.map((entry) => entry.body),
          chunkKey,
        );
        if (outcome.ok) {
          for (const entry of validItems) deliveredIndexes.push(entry.originalIndex);
        } else {
          firstFailure ??= outcome;
          for (const entry of validItems) failedIndexes.push(entry.originalIndex);
        }
      }

      return firstFailure
        ? { deliveredIndexes, failedIndexes, firstFailure }
        : { deliveredIndexes, failedIndexes };
    },
  };
}
