import { openDirectory } from '../directory/directory';
import { outbox, type OutboxMessage } from '../directory/schema';
import {
  hasProductionMailConfig,
  httpsOriginOf,
  publicOriginOf,
  type MailConfigEnv,
} from './origin';
import {
  resendEmailAdapter,
  resendEndpoint,
  resendTimeoutMs,
  type EmailDeliveryResult,
} from './resend';
import { renderEmail, type EmailSection, type EmailTemplateInput } from './templates';

export { hasProductionMailConfig, httpsOriginOf, publicOriginOf };
export { resendEmailAdapter, resendEndpoint, resendTimeoutMs, renderEmail };
export type { EmailDeliveryResult, EmailSection, MailConfigEnv };

/**
 * Selects email delivery strictly by environment (`CLAUDE.md` Rule 6):
 * - In `local` and `preview` (and tests): ALWAYS `'outbox'` — NEVER makes outbound HTTP calls,
 *   even if `EMAIL_PROVIDER='resend'` and `RESEND_API_KEY` are present!
 * - In `production` with complete Resend configuration (`EMAIL_PROVIDER === 'resend'`,
 *   `RESEND_API_KEY`, `RESEND_FROM`, HTTPS `APP_ORIGIN`): `'resend'`.
 * - Anywhere else (unset or unconfigured environment): `'disabled'`.
 */
export function mailModeOf(env: MailConfigEnv): 'outbox' | 'resend' | 'disabled' {
  if (env.ENVIRONMENT === 'local' || env.ENVIRONMENT === 'preview') return 'outbox';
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

/**
 * Delivers one outbound email through the environment-selected channel:
 * - `'outbox'` (`local` / `preview`): writes to D1 `outbox`, never calls `fetch`.
 * - `'resend'` (`production` with Resend configured): sends via Resend API, never writes `outbox`.
 * - `'disabled'`: refuses without touching `outbox` or the network.
 */
export async function deliverEmail(
  env: Env,
  email: OutboundEmail,
  options: { fetch?: typeof fetch } = {},
): Promise<EmailDeliveryResult> {
  const mode = mailModeOf(env);
  if (mode === 'disabled') {
    return { ok: false, retryable: false, reason: 'misconfigured' };
  }
  if (mode === 'outbox') {
    await outboxInsertFor(env, email).onConflictDoNothing().run();
    return { ok: true };
  }
  const rendered = renderEmail(templateInputFor(email));
  const adapter = resendEmailAdapter(env.RESEND_API_KEY ?? '', options.fetch);
  return adapter.send({
    from: env.RESEND_FROM ?? '',
    to: email.to,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    idempotencyKey: email.idempotencyKey ?? email.id,
  });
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

/** Runs async delivery callbacks in small concurrent chunks to stay bounded under Worker limits. */
export async function runInChunks<T, R>(
  items: readonly T[],
  chunkSize: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    results.push(...(await Promise.all(chunk.map(task))));
  }
  return results;
}
