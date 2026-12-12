import { Link } from '@tanstack/react-router';
import { Check, Copy } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTitleTakesKeyboard } from '../shell/chapter';
import { breakable } from '../tasks/task-parts';
import { connectClaudeWords as words } from '../text/connector';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { oncePerGesture } from '../ui/keyboard';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';

/**
 * The top card of `/<chapter>/profile/claude` (story 11.3): back link, page title,
 * plain-English setup steps, one-click connector address copy button, and Claude plan note.
 */
export function ConnectClaudeSteps({
  address,
  chapterName,
  chapterSlug,
}: {
  address: string;
  chapterName: string;
  chapterSlug: string;
}) {
  const showToast = useToast();
  const { ref: titleRef, tabIndex: titleTabIndex } = useTitleTakesKeyboard();
  const stepsId = useId();
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      if (copiedTimer.current !== undefined) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  const copyAddress = () => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(address);
        setCopied(true);
        if (copiedTimer.current !== undefined) window.clearTimeout(copiedTimer.current);
        copiedTimer.current = window.setTimeout(() => {
          setCopied(false);
        }, 2000);
        showToast({ message: words.copiedAddress });
      } catch {
        showToast({ message: words.copyFailed });
      }
    })();
  };

  return (
    <Card className="grid grid-cols-1 gap-8">
      <Link
        to="/$chapter/profile"
        params={{ chapter: chapterSlug }}
        state={{ pressed: true }}
        className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
      >
        {words.back}
      </Link>
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1
            ref={titleRef}
            tabIndex={titleTabIndex}
            className="text-title break-words sm:text-title-lg"
          >
            {words.title}
          </h1>
          <p className="text-body-sm leading-reading text-ink-soft">{words.whatFor(chapterName)}</p>
        </div>
        <section aria-labelledby={stepsId} className="grid grid-cols-1 gap-16">
          <h2 id={stepsId} className="text-title-sm">
            {words.stepsHeading}
          </h2>
          <ol className="grid grid-cols-1 gap-16">
            <li className="grid grid-cols-1 justify-items-start gap-12">
              <div className="grid grid-cols-1 gap-4">
                <p className="text-body">{words.step1Title}</p>
                <p className="text-body-sm leading-reading text-ink-soft">{words.step1Body}</p>
              </div>
              <div className="grid w-full grid-cols-1 gap-4 rounded-field border border-line bg-canvas px-16 py-12">
                <p className="text-caption text-ink-soft">{words.addressLabel}</p>
                <code className="block w-fit max-w-full font-sans text-body-sm wrap-anywhere select-all">
                  {breakable(address)}
                </code>
              </div>
              <Button variant="primary" dense {...oncePerGesture(copyAddress)}>
                <Icon icon={copied ? Check : Copy} />
                {words.copyAddress}
              </Button>
            </li>
            <li className="grid grid-cols-1 gap-4">
              <p className="text-body">{words.step2Title}</p>
              <p className="text-body-sm leading-reading text-ink-soft">{words.step2Body}</p>
            </li>
            <li className="grid grid-cols-1 gap-4">
              <p className="text-body">{words.step3Title}</p>
              <p className="text-body-sm leading-reading text-ink-soft">
                {words.step3Body(chapterName)}
              </p>
            </li>
          </ol>
        </section>
        <p className="border-t border-line pt-16 text-body-sm leading-reading text-ink-soft">
          {words.planNote}
        </p>
      </div>
    </Card>
  );
}
