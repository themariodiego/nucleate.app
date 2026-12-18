import { parseSlackWebhookUrl } from '@nucleate/shared/slack';

/** Outcome of attempting to deliver one Slack post through the configured adapter. */
export type SlackDeliveryResult =
  | { ok: true }
  | { ok: false; retryable: boolean; reason: 'invalid-url' | 'upstream' | 'rejected' | 'network' };

/**
 * Small outbound adapter boundary for Slack incoming webhooks (`docs/ARCHITECTURE.md` §9).
 * In local dev, tests and preview (`SLACK_PROVIDER` unset or `'outbox'`, or `ENVIRONMENT` is
 * `'local'` or `'preview'`), `outboxSlackAdapter` records posts locally and NEVER makes outbound
 * network requests (`CLAUDE.md` rule 6).
 */
export interface SlackAdapter {
  readonly mode: 'outbox' | 'webhook';
  send(input: { webhookUrl: string; text: string }): Promise<SlackDeliveryResult>;
}

/** Local/test/preview adapter: validates the webhook URL shape and never touches the network. */
export const outboxSlackAdapter: SlackAdapter = {
  mode: 'outbox',
  send({ webhookUrl }) {
    if (!parseSlackWebhookUrl(webhookUrl)) {
      return Promise.resolve({ ok: false, retryable: false, reason: 'invalid-url' });
    }
    return Promise.resolve({ ok: true });
  },
};

/** Timeout applied to outbound Slack webhook HTTP POST requests in production. */
export const slackWebhookTimeoutMs = 5_000;

/**
 * Escapes Slack `mrkdwn` control characters (`&`, `<`, `>`) so member display names or titles
 * cannot inject `<!channel>` mentions or disguised `<url|label>` links into webhook payloads.
 */
export function escapeSlackMrkdwn(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Production Slack incoming webhook adapter. Re-validates the URL against SSRF rules before
 * posting JSON `{ text }` (with Slack `mrkdwn` control characters escaped) using
 * `redirect: 'manual'` (explicitly rejecting all `3xx` / opaque redirect responses) and an
 * explicit timeout.
 */
export function webhookSlackAdapter(fetchFn: typeof fetch = fetch): SlackAdapter {
  return {
    mode: 'webhook',
    async send({ webhookUrl, text }) {
      const canonical = parseSlackWebhookUrl(webhookUrl);
      if (!canonical) return { ok: false, retryable: false, reason: 'invalid-url' };
      try {
        const response = await fetchFn(canonical, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: escapeSlackMrkdwn(text) }),
          redirect: 'manual',
          signal: AbortSignal.timeout(slackWebhookTimeoutMs),
        });
        await response.body?.cancel();
        const responseType: string = response.type;
        if (
          responseType === 'opaqueredirect' ||
          (response.status >= 300 && response.status < 400)
        ) {
          return { ok: false, retryable: false, reason: 'rejected' };
        }
        if (response.ok) return { ok: true };
        if (response.status === 429 || response.status >= 500) {
          return { ok: false, retryable: true, reason: 'upstream' };
        }
        return { ok: false, retryable: false, reason: 'rejected' };
      } catch {
        return { ok: false, retryable: true, reason: 'network' };
      }
    },
  };
}

/**
 * Chooses the Slack adapter for the current Worker environment.
 * Rule 6 ("Nothing leaves the repository on its own"): local and preview environments ALWAYS use
 * the outbox adapter even if `SLACK_PROVIDER` is set.
 */
export function slackAdapterFor(
  env: Pick<Env, 'ENVIRONMENT'> & { SLACK_PROVIDER?: string | undefined },
): SlackAdapter {
  if (env.ENVIRONMENT === 'local' || env.ENVIRONMENT === 'preview') return outboxSlackAdapter;
  if (env.SLACK_PROVIDER === 'webhook') return webhookSlackAdapter();
  return outboxSlackAdapter;
}
