import { safeGuideLink, sectionsOf } from '@nucleate/shared';
import { type ReactNode } from 'react';
import { Square, SquareCheck } from 'lucide-react';
import { text } from '../text';
import { inSentence } from '../ui/title-link';

const linkStyle =
  inSentence +
  ' inline-flex min-h-control-dense min-w-control-dense max-w-full items-center align-middle wrap-anywhere';

function inline(words: string) {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of words.matchAll(/\[([^\]\n]+)\]\(([^\s()]+)\)/g)) {
    const href = safeGuideLink(match[2] ?? '');
    parts.push(
      words.slice(from, match.index),
      href ? (
        <a key={match.index} href={href} className={linkStyle}>
          {match[1]}
        </a>
      ) : (
        match[0]
      ),
    );
    from = match.index + match[0].length;
  }
  return [...parts, words.slice(from)];
}

function blocksOf(body: string) {
  interface Block {
    type: 'paragraph' | 'ul' | 'ol' | 'check';
    lines: string[];
  }
  const blocks: Block[] = [];
  let last: Block | undefined;
  for (const line of body.split('\n')) {
    if (!line.trim()) {
      last = undefined;
      continue;
    }
    const match = /^\s*(?:(?:[-*])\s+(\[[xX ]\]\s+)?|(\d+)\.\s+)(.*)$/.exec(line);
    const type = !match ? 'paragraph' : match[1] ? 'check' : match[2] ? 'ol' : 'ul';
    if (last?.type !== type) {
      last = { type, lines: [] };
      blocks.push(last);
    }
    last.lines.push(match ? (match[1] ?? '') + (match[3] ?? '') : line);
  }
  return blocks;
}

function Blocks({ body }: { body: string }) {
  return blocksOf(body).map(({ type, lines }, i) => {
    if (type === 'paragraph')
      return (
        <p key={i} className="leading-reading whitespace-pre-line wrap-anywhere">
          {inline(lines.join('\n'))}
        </p>
      );
    const List = type === 'ol' ? 'ol' : 'ul';
    const listStyle = type === 'ol' ? 'list-decimal pl-24' : type === 'ul' ? 'list-disc pl-24' : '';
    return (
      <List key={i} className={'grid gap-8 leading-reading wrap-anywhere ' + listStyle}>
        {lines.map((line, at) => (
          <li key={at}>
            {type === 'check' ? (
              <label className="flex items-start gap-8">
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={line[1]?.toLowerCase() === 'x'}
                  disabled
                />
                {line[1]?.toLowerCase() === 'x' ? (
                  <SquareCheck aria-hidden className="mt-4 size-16 shrink-0" />
                ) : (
                  <Square aria-hidden className="mt-4 size-16 shrink-0" />
                )}
                <span>{inline(line.slice(3).trimStart())}</span>
              </label>
            ) : (
              inline(line)
            )}
          </li>
        ))}
      </List>
    );
  });
}

/** Reader, preview and comparison all draw exactly the same safe content. Only the reader has jump targets. */
export function GuideBody({ body, jump = false }: { body: string; jump?: boolean }) {
  const sections = sectionsOf(body);
  const words = text.playbooks;
  return (
    <>
      {jump && sections.length > 0 && (
        <nav
          aria-label={words.contents}
          className="grid grid-cols-1 justify-items-start rounded-field bg-canvas p-16"
        >
          <h2 className="text-title-sm">{words.contents}</h2>
          {sections.map(({ heading }, i) => (
            <a key={i} href={`#section-${i + 1}`} className={linkStyle}>
              {heading ?? words.overview}
            </a>
          ))}
        </nav>
      )}
      {sections.map(({ heading, body: content }, i) => (
        <section key={i} className="grid grid-cols-1 gap-12">
          <h2
            id={jump ? `section-${i + 1}` : undefined}
            tabIndex={jump ? -1 : undefined}
            className="w-fit max-w-full text-title-sm wrap-anywhere"
          >
            {heading ?? words.overview}
          </h2>
          <Blocks body={content} />
        </section>
      ))}
    </>
  );
}
