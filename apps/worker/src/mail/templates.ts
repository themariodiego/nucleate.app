export interface EmailSection {
  heading: string;
  lines: readonly string[];
}

export type EmailTemplateInput =
  | { kind: 'sign-in'; link: string }
  | { kind: 'invitation'; link: string; chapterName?: string }
  | {
      kind: 'mention' | 'review';
      chapterName: string;
      summary: string;
      link: string;
      unsubscribeLink: string;
    }
  | {
      kind: 'digest';
      chapterName: string;
      summary: string;
      sections: readonly EmailSection[];
      link: string;
      unsubscribeLink: string;
    }
  | {
      kind: 'release-notes';
      chapterName: string;
      version: string;
      subject: string;
      summary: string;
      sections: readonly EmailSection[];
      link: string;
    }
  | {
      kind: 'maintainer-feedback';
      chapterName: string;
      summary: string;
      sections: readonly EmailSection[];
      link: string;
    };

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const htmlEscapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => htmlEscapes[ch] ?? ch);
}

/** Strips CR/LF and control characters so email subjects can never inject headers. */
function singleLine(value: string): string {
  return value.replace(/[\r\n\t]+/g, ' ').trim();
}

function safeHref(url: string): string {
  const parsed = URL.parse(url);
  if (parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
    return escapeHtml(url);
  }
  return '#';
}

function wrapHtml(options: {
  eyebrow?: string;
  heading: string;
  paragraphs: readonly string[];
  sections?: readonly EmailSection[];
  cta?: { label: string; url: string };
  footer?: { note: string; linkLabel?: string; linkUrl?: string };
}): string {
  const eyebrowHtml = options.eyebrow
    ? `<p style="margin:0 0 8px;font-size:13px;line-height:1.4;color:#5b616e;">${escapeHtml(options.eyebrow)}</p>`
    : '';
  const headingHtml = `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;font-weight:600;color:#111318;">${escapeHtml(options.heading)}</h1>`;
  const bodyHtml = options.paragraphs
    .map(
      (line) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#111318;">${escapeHtml(line)}</p>`,
    )
    .join('');
  const sectionsHtml = (options.sections ?? [])
    .filter((section) => section.lines.length > 0)
    .map(
      (section) =>
        `<h2 style="margin:20px 0 8px;font-size:15px;line-height:1.4;font-weight:600;color:#111318;">${escapeHtml(section.heading)}</h2>` +
        `<ul style="margin:0 0 12px;padding-left:20px;font-size:14px;line-height:1.55;color:#111318;">` +
        section.lines
          .map((item) => `<li style="margin:0 0 6px;">${escapeHtml(item)}</li>`)
          .join('') +
        `</ul>`,
    )
    .join('');
  const ctaHtml = options.cta
    ? `<p style="margin:24px 0 16px;"><a href="${safeHref(options.cta.url)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111318;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">${escapeHtml(options.cta.label)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#5b616e;word-break:break-all;">Or open this link: ${escapeHtml(options.cta.url)}</p>`
    : '';
  const footerLinkHtml =
    options.footer?.linkLabel && options.footer.linkUrl
      ? ` <a href="${safeHref(options.footer.linkUrl)}" style="color:#5b616e;text-decoration:underline;">${escapeHtml(options.footer.linkLabel)}</a>`
      : '';
  const footerHtml = options.footer
    ? `<hr style="margin:24px 0 16px;border:0;border-top:1px solid #e5e7eb;" /><p style="margin:0;font-size:13px;line-height:1.5;color:#5b616e;">${escapeHtml(options.footer.note)}${footerLinkHtml}</p>`
    : '';

  return (
    `<!doctype html><html lang="en"><body style="margin:0;padding:24px 16px;background:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111318;">` +
    `<div style="max-width:560px;margin:0 auto;padding:28px 24px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">` +
    `${eyebrowHtml}${headingHtml}${bodyHtml}${sectionsHtml}${ctaHtml}${footerHtml}` +
    `</div></body></html>`
  );
}

function formatSectionsText(sections: readonly EmailSection[]): string {
  const nonEmpty = sections.filter((section) => section.lines.length > 0);
  if (nonEmpty.length === 0) return '';
  return nonEmpty
    .map((section) => `${section.heading}\n${section.lines.map((line) => `- ${line}`).join('\n')}`)
    .join('\n\n');
}

/**
 * Renders plain-English subject, text, and clean minimal HTML for all 6 outbound email kinds.
 */
export function renderEmail(input: EmailTemplateInput): RenderedEmail {
  switch (input.kind) {
    case 'sign-in': {
      const subject = 'Your Nucleate sign-in link';
      const text = [
        'Sign in to nucleate.app',
        '',
        'Use this link to sign in to your chapter workspace:',
        input.link,
        '',
        'This link works once, for 15 minutes. If you did not ask for it, you can ignore this email.',
      ].join('\n');
      const html = wrapHtml({
        eyebrow: 'nucleate.app',
        heading: 'Sign in to your chapter',
        paragraphs: ['Use the button below to sign in to your chapter workspace.'],
        cta: { label: 'Sign in', url: input.link },
        footer: {
          note: 'This link works once, for 15 minutes. If you did not ask for it, you can ignore this email.',
        },
      });
      return { subject, text, html };
    }

    case 'invitation': {
      const target = input.chapterName ? singleLine(input.chapterName) : 'nucleate.app';
      const subject = input.chapterName
        ? singleLine(`You’re invited to ${target} on nucleate.app`)
        : 'You’re invited to nucleate.app';
      const text = [
        `You’re invited to ${target}`,
        '',
        'Open your invitation to join your chapter workspace:',
        input.link,
        '',
        'This invitation works once, within 14 days.',
      ].join('\n');
      const html = wrapHtml({
        eyebrow: 'nucleate.app',
        heading: `You’re invited to ${target}`,
        paragraphs: ['Open your invitation to join your chapter workspace.'],
        cta: { label: 'Accept invitation', url: input.link },
        footer: { note: 'This invitation works once, within 14 days.' },
      });
      return { subject, text, html };
    }

    case 'mention':
    case 'review': {
      const chapter = singleLine(input.chapterName);
      const isMention = input.kind === 'mention';
      const subject = singleLine(
        isMention
          ? `[${chapter}] You were mentioned on a task`
          : `[${chapter}] Update on your task review`,
      );
      const categoryLabel = isMention ? 'mention emails' : 'review emails';
      const text = [
        input.summary,
        '',
        'Open the task:',
        input.link,
        '',
        `Turn off ${categoryLabel} for ${chapter}:`,
        input.unsubscribeLink,
      ].join('\n');
      const html = wrapHtml({
        eyebrow: chapter,
        heading: isMention ? 'You were mentioned' : 'Task review update',
        paragraphs: [input.summary],
        cta: { label: 'Open task', url: input.link },
        footer: {
          note: `You can change email settings any time, or`,
          linkLabel: `turn off ${categoryLabel}.`,
          linkUrl: input.unsubscribeLink,
        },
      });
      return { subject, text, html };
    }

    case 'digest': {
      const chapter = singleLine(input.chapterName);
      const subject = singleLine(`[${chapter}] Weekly digest — ${input.summary}`);
      const sectionsText = formatSectionsText(input.sections);
      const text = [
        `${chapter} — ${input.summary}`,
        ...(sectionsText ? ['', sectionsText] : ['', 'No task updates to report this week.']),
        '',
        'Open the board:',
        input.link,
        '',
        `Turn off weekly digest emails for ${chapter}:`,
        input.unsubscribeLink,
      ].join('\n');
      const hasLines = input.sections.some((section) => section.lines.length > 0);
      const html = wrapHtml({
        eyebrow: chapter,
        heading: 'Weekly digest',
        paragraphs: hasLines
          ? [input.summary]
          : [input.summary, 'No task updates to report this week.'],
        sections: input.sections,
        cta: { label: 'Open board', url: input.link },
        footer: {
          note: 'You can change email settings any time, or',
          linkLabel: 'turn off weekly digest emails.',
          linkUrl: input.unsubscribeLink,
        },
      });
      return { subject, text, html };
    }

    case 'release-notes': {
      const chapter = singleLine(input.chapterName);
      const subject = singleLine(input.subject);
      const sectionsText = formatSectionsText(input.sections);
      const text = [
        input.subject,
        '',
        input.summary,
        ...(sectionsText ? ['', sectionsText] : []),
        '',
        'Read What’s new:',
        input.link,
        '',
        `You received this email because you opted in to release notes in ${chapter}.`,
      ].join('\n');
      const html = wrapHtml({
        eyebrow: `${chapter} · Version ${input.version}`,
        heading: `What’s new in version ${input.version}`,
        paragraphs: [input.summary],
        sections: input.sections,
        cta: { label: 'Read What’s new', url: input.link },
        footer: {
          note: `You received this email because you opted in to release notes in ${chapter}.`,
        },
      });
      return { subject, text, html };
    }

    case 'maintainer-feedback': {
      const chapter = singleLine(input.chapterName);
      const subject = singleLine(`[nucleate.app feedback] ${input.summary}`);
      const sectionsText = formatSectionsText(input.sections);
      const text = [
        input.summary,
        ...(sectionsText ? ['', sectionsText] : []),
        '',
        'Chapter feedback page:',
        input.link,
      ].join('\n');
      const html = wrapHtml({
        eyebrow: chapter,
        heading: input.summary,
        paragraphs: [],
        sections: input.sections,
        cta: { label: 'Open feedback', url: input.link },
        footer: { note: 'Passed to nucleate.app maintainers by a chapter lead.' },
      });
      return { subject, text, html };
    }
  }
}
