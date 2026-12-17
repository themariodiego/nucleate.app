import { openDirectory } from '../directory/directory';
import { outbox, type OutboxMessage } from '../directory/schema';
import {
  hasProductionMailConfig,
  httpsOriginOf,
  publicOriginOf,
  type MailConfigEnv,
} from './origin';
import {
  resendBatchEndpoint,
  resendBatchMaxSize,
  resendEmailAdapter,
  resendEndpoint,
  resendTimeoutMs,
  type BatchEmailDeliveryResult,
  type EmailDeliveryResult,
  type ResendEmailPayload,
  type ResendOptions,
} from './resend';
import { renderEmail, type EmailSection, type EmailTemplateInput } from './templates';

export { hasProductionMailConfig, httpsOriginOf, publicOriginOf };
export {
  resendBatchEndpoint,
  resendBatchMaxSize,
  resendEmailAdapter,
  resendEndpoint,
  resendTimeoutMs,
  renderEmail,
};
export type { BatchEmailDeliveryResult, EmailDeliveryResult, EmailSection, MailConfigEnv };

/**
 * Selects email delivery strictly by build + runtime environment (`CLAUDE.md` Rule 6):
 * - In `local` and `preview` builds (`__LOCAL_OR_PREVIEW__` true): ALWAYS `'outbox'` — NEVER
 *   makes outbound HTTP calls, even if `EMAIL_PROVIDER='resend'` and `RESEND_API_KEY` are set.
 * - In production builds (`__LOCAL_OR_PREVIEW__` false): NEVER returns `'outbox'`, even if
 *   `ENVIRONMENT` were misconfigured, so raw tokens can never be written to D1 `outbox`.
 * - In `production` with complete Resend configuration (`EMAIL_PROVIDER === 'resend'`,
 *   `RESEND_API_KEY`, `RESEND_FROM`, HTTPS `APP_ORIGIN`): `'resend'`.
 * - Anywhere else: `'disabled'`.
 */
export function mailModeOf(env: MailConfigEnv): 'outbox' | 'resend' | 'disabled' {
  if (__LOCAL_OR_PREVIEW__ && (env.ENVIRONMENT === 'local' || env.ENVIRONMENT === 'preview')) {
    return 'outbox';
  }
  if (hasProductionMailConfig(env)) return 'resend';
  return 'disabled';
}

interface OutboundBase {
  id: string;
  to: string;
  createdAt: Date;
  idempotencyKey?: string;
}

export type OutboundEmail =
  | (OutboundBase & { kind: 'sign-in'; link: string })
  | (OutboundBase & { kind: 'invitation'; link: string; chapterName?: string })
  | (OutboundBase & {
      kind: 'mention' | 'review';
      chapterName: string;
      summary: string;
      link: string;
      outboxLink?: string;
      unsubscribeLink: string;
      outboxStop?: string;
    })
  | (OutboundBase & {
      kind: 'digest';
      chapterName: string;
      summary: string;
      sections: readonly EmailSection[];
      link: string;
      outboxLink?: string;
      unsubscribeLink: string;
      outboxStop?: string;
    })
  | (OutboundBase & {
      kind: 'release-notes';
      chapterName: string;
      version: string;
      subject: string;
      summary: string;
      sections: readonly EmailSection[];
      link: string;
      outboxLink?: string;
    })
  | (OutboundBase & {
      kind: 'maintainer-feedback';
      chapterName: string;
      summary: string;
      sections: readonly EmailSection[];
      link: string;
      outboxLink?: string;
    });

function outboxRowFor(email: OutboundEmail): {
  id: string;
  to: string;
  link: string;
  message?: OutboxMessage;
  createdAt: Date;
} {
  const base = { id: email.id, to: email.to, createdAt: email.createdAt };
  switch (email.kind) {
    case 'sign-in':
    case 'invitation':
      return { ...base, link: email.link };
    case 'mention':
    case 'review':
      return {
        ...base,
        link: email.outboxLink ?? email.link,
        message: {
          kind: email.kind,
          summary: email.summary,
          sections: [],
          stop: email.outboxStop ?? email.unsubscribeLink,
        },
      };
    case 'digest':
      return {
        ...base,
        link: email.outboxLink ?? email.link,
        message: {
          kind: 'digest',
          summary: email.summary,
          sections: email.sections.map((s) => ({ heading: s.heading, lines: [...s.lines] })),
          stop: email.outboxStop ?? email.unsubscribeLink,
        },
      };
    case 'release-notes':
      return {
        ...base,
        link: email.outboxLink ?? email.link,
        message: {
          kind: 'release-notes',
          version: email.version,
          subject: email.subject,
          summary: email.summary,
          sections: email.sections.map((s) => ({ heading: s.heading, lines: [...s.lines] })),
        },
      };
    case 'maintainer-feedback':
      return {
        ...base,
        link: email.outboxLink ?? email.link,
        message: {
          kind: 'maintainer-feedback',
          summary: email.summary,
          sections: email.sections.map((s) => ({ heading: s.heading, lines: [...s.lines] })),
        },
      };
  }
}

/** Builds a Drizzle D1 insert into `outbox` so callers can combine it in an atomic batch. */
export function outboxInsertFor(env: Env, email: OutboundEmail) {
  return openDirectory(env).insert(outbox).values(outboxRowFor(email));
}

function templateInputFor(email: OutboundEmail): EmailTemplateInput {
  switch (email.kind) {
    case 'sign-in':
      return { kind: 'sign-in', link: email.link };
    case 'invitation':
      return {
        kind: 'invitation',
        link: email.link,
        ...(email.chapterName !== undefined && { chapterName: email.chapterName }),
      };
    case 'mention':
    case 'review':
      return {
        kind: email.kind,
        chapterName: email.chapterName,
        summary: email.summary,
        link: email.link,
        unsubscribeLink: email.unsubscribeLink,
      };
    case 'digest':
      return {
        kind: 'digest',
        chapterName: email.chapterName,
        summary: email.summary,
        sections: email.sections,
        link: email.link,
        unsubscribeLink: email.unsubscribeLink,
      };
    case 'release-notes':
      return {
        kind: 'release-notes',
        chapterName: email.chapterName,
        version: email.version,
        subject: email.subject,
        summary: email.summary,
        sections: email.sections,
        link: email.link,
      };
    case 'maintainer-feedback':
      return {
        kind: 'maintainer-feedback',
        chapterName: email.chapterName,
        summary: email.summary,
        sections: email.sections,
        link: email.link,
      };
  }
}

function resendPayloadFor(env: Env, email: OutboundEmail): ResendEmailPayload {
  const rendered = renderEmail(templateInputFor(email));
  return {
    from: env.RESEND_FROM ?? '',
    to: email.to,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    idempotencyKey: email.idempotencyKey ?? email.id,
  };
}

/**
 * Delivers one outbound email through the environment-selected channel:
 * - `'outbox'` (`local` / `preview` only): writes to D1 `outbox`, never calls `fetch`.
 * - `'resend'` (`production` with Resend configured): sends via Resend API, never writes `outbox`.
 * - `'disabled'`: refuses without touching `outbox` or the network.
 */
export async function deliverEmail(
  env: Env,
  email: OutboundEmail,
  options: ResendOptions = {},
): Promise<EmailDeliveryResult> {
  const mode = mailModeOf(env);
  if (mode === 'disabled') {
    return { ok: false, retryable: false, reason: 'misconfigured' };
  }
  if (__LOCAL_OR_PREVIEW__ && mode === 'outbox') {
    await outboxInsertFor(env, email).onConflictDoNothing().run();
    return { ok: true };
  }
  const adapter = resendEmailAdapter(env.RESEND_API_KEY ?? '', options);
  return adapter.send(resendPayloadFor(env, email));
}

/**
 * Sends a batch of rendered emails directly through Resend's Batch API (`POST /emails/batch`,
 * chunked at <= 100 emails per request with bounded 429/5xx retry). Refuses unless `env` is in
 * `'resend'` mode so local/preview can never make outbound HTTP calls.
 */
export async function sendResendBatch(
  env: Env,
  emails: readonly OutboundEmail[],
  idempotencyKey?: string,
  options: ResendOptions = {},
): Promise<BatchEmailDeliveryResult> {
  if (emails.length === 0) return { deliveredIndexes: [], failedIndexes: [] };
  if (mailModeOf(env) !== 'resend') {
    return {
      deliveredIndexes: [],
      failedIndexes: emails.map((_, index) => index),
      firstFailure: { ok: false, retryable: false, reason: 'misconfigured' },
    };
  }
  const adapter = resendEmailAdapter(env.RESEND_API_KEY ?? '', options);
  return adapter.sendBatch(
    emails.map((email) => resendPayloadFor(env, email)),
    idempotencyKey,
  );
}

/**
 * Delivers 1 or more outbound emails through the environment-selected channel:
 * - `'outbox'` (`local` / `preview` only): writes chunked D1 `outbox` inserts, never calls `fetch`.
 * - `'resend'`: uses single `POST /emails` when `emails.length === 1` and Resend Batch API
 *   (`POST /emails/batch`) when `emails.length > 1`, both with bounded 429/5xx retry.
 */
export async function deliverEmailBatch(
  env: Env,
  emails: readonly OutboundEmail[],
  options: ResendOptions & { idempotencyKey?: string } = {},
): Promise<BatchEmailDeliveryResult> {
  if (emails.length === 0) return { deliveredIndexes: [], failedIndexes: [] };
  const mode = mailModeOf(env);
  if (mode === 'disabled') {
    return {
      deliveredIndexes: [],
      failedIndexes: emails.map((_, index) => index),
      firstFailure: { ok: false, retryable: false, reason: 'misconfigured' },
    };
  }
  if (__LOCAL_OR_PREVIEW__ && mode === 'outbox') {
    const directory = openDirectory(env);
    const rows = emails.map((email) => outboxInsertFor(env, email).onConflictDoNothing());
    const chunkSize = 25;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const [first, ...rest] = rows.slice(i, i + chunkSize);
      if (first) await directory.batch([first, ...rest]);
    }
    return { deliveredIndexes: emails.map((_, index) => index), failedIndexes: [] };
  }
  if (emails.length === 1 && emails[0]) {
    const outcome = await deliverEmail(env, emails[0], options);
    return outcome.ok
      ? { deliveredIndexes: [0], failedIndexes: [] }
      : { deliveredIndexes: [], failedIndexes: [0], firstFailure: outcome };
  }
  return sendResendBatch(env, emails, options.idempotencyKey, options);
}

/**
 * Formats a safe log line for a failed email delivery: never includes recipient emails, API keys,
 * tokens, or email content.
 */
export function reportMailFailure(
  kind: OutboundEmail['kind'],
  outcome: Extract<EmailDeliveryResult, { ok: false }>,
): string {
  const status = outcome.status !== undefined ? ` status=${outcome.status}` : '';
  return `delivering ${kind} email failed: ${outcome.reason}${status}`;
}
