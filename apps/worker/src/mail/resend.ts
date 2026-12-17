/** Resend transactional email API endpoint. */
export const resendEndpoint = 'https://api.resend.com/emails';

/** Timeout applied to outbound Resend HTTP POST requests in production. */
export const resendTimeoutMs = 10_000;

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

export interface EmailAdapter {
  readonly mode: 'outbox' | 'resend';
  send(payload: ResendEmailPayload): Promise<EmailDeliveryResult>;
}

/**
 * Production Resend email delivery adapter (`POST https://api.resend.com/emails`).
 * Never logs API keys, recipient addresses, tokens, or upstream response bodies.
 */
export function resendEmailAdapter(apiKey: string, fetchFn: typeof fetch = fetch): EmailAdapter {
  return {
    mode: 'resend',
    async send(payload) {
      const key = apiKey.trim();
      const from = payload.from.trim();
      const to = payload.to.trim();
      if (!key || !from || !to) {
        return { ok: false, retryable: false, reason: 'misconfigured' };
      }
      const headers: Record<string, string> = {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      };
      if (payload.idempotencyKey) headers['Idempotency-Key'] = payload.idempotencyKey;
      try {
        const response = await fetchFn(resendEndpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            from,
            to: [to],
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(resendTimeoutMs),
        });
        if (response.ok) {
          let id: string | undefined;
          try {
            const data: unknown = await response.json();
            if (typeof data === 'object' && data !== null && 'id' in data) {
              const rawId = data.id;
              if (typeof rawId === 'string') id = rawId;
            }
          } catch {
            // 2xx with non-JSON or empty body still counts as delivered.
          }
          return id ? { ok: true, id } : { ok: true };
        }
        // Always discard upstream error bodies without logging them (they may echo recipient info).
        await response.body?.cancel();
        if (response.status === 429 || response.status >= 500) {
          return { ok: false, retryable: true, status: response.status, reason: 'upstream' };
        }
        return { ok: false, retryable: false, status: response.status, reason: 'rejected' };
      } catch {
        return { ok: false, retryable: true, reason: 'network' };
      }
    },
  };
}
