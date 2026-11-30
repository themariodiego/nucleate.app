import { demoInboxSchema, timeOfDay, type DemoInbox as Emails } from '@nucleate/shared';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ask, refusalOf } from '../api';
import { Bar } from '../ui/skeleton';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Page } from '../ui/page';
import { BackLink, LineLink } from './demo-link';
import { words } from './words';

const said = words.inbox;
const inbox = async () => demoInboxSchema.parse(await (await ask('/api/demo/inbox')).json());

/** One email: to whom, what it is and when, and its link, whose name says whose it is. */
function Email({ email }: { email: Emails[number] }) {
  const { to, kind, link, sentAt } = email;
  return (
    <li className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
      <span className="break-words">{to}</span>
      <span className="text-body-sm text-ink-soft">
        <span>{said.kind[kind]}</span> ·{' '}
        <time dateTime={sentAt}>{timeOfDay(new Date(sentAt))}</time>
      </span>
      {'summary' in email && (
        <>
          <p className="w-fit wrap-anywhere">{email.summary}</p>
          {email.sections.map(({ heading, lines }) => (
            <div key={heading} role="group" aria-label={heading} className="grid gap-4">
              <h3 className="text-body">{heading}</h3>
              {(lines.length ? lines : [said.none]).map((line, at) => (
                <p key={at} className="text-body-sm w-fit wrap-anywhere">
                  {line}
                </p>
              ))}
            </div>
          ))}
        </>
      )}
      <LineLink href={link}>
        {said.open[kind]}
        {!('summary' in email) && <span className="sr-only">{said.to(to)}</span>}
      </LineLink>
      {'stop' in email && (
        <LineLink href={email.stop}>
          {said.stop[email.kind]}
          <span className="sr-only">{said.to(to)}</span>
        </LineLink>
      )}
    </li>
  );
}

/**
 * The demo inbox, a part of the demo page (answer A20): the emails the preview would have sent to
 * demo addresses, each with the link it carries. The door has let this browser in before it is
 * drawn. `onShut` is called when the server refuses it all the same, because the code has changed.
 *
 * It asks as it opens, when Check again is pressed, and when the window comes back into use, as
 * somebody returns from the tab where they asked for a link. The list as it was last answered
 * stays while it asks. What asks and leads away stands in the first card, above the list, so that
 * nothing a person presses moves when the list comes, grows or empties.
 */
export function DemoInbox({ onShut }: { onShut: () => void }) {
  const [emails, setEmails] = useState<Emails>();
  // What is asked now, if anything: a press shows on the button, and its answer is said aloud.
  const [checking, setChecking] = useState<'opened' | 'pressed' | 'returned' | undefined>('opened');
  const [failed, setFailed] = useState(false);
  const heading = useId();
  // Every question has its number: an answer that comes after a later question was sent is dropped.
  const sent = useRef(0);
  // The door as it is drawn now: its way of asking for the code anew is made with each drawing.
  const shut = useRef(onShut);
  useEffect(() => {
    shut.current = onShut;
  });
  const check = useCallback((why: 'opened' | 'pressed' | 'returned') => {
    sent.current += 1;
    const number = sent.current;
    setChecking(why);
    inbox().then(
      (answer) => {
        if (number !== sent.current) return;
        setEmails(answer);
        setFailed(false);
        setChecking(undefined);
      },
      (error: unknown) => {
        if (number !== sent.current) return;
        // The door draws the code's form in this screen's place: until then it waits.
        if (refusalOf(error) === 'signed-out') shut.current();
        else {
          setFailed(true);
          setChecking(undefined);
        }
      },
    );
  }, []);
  useEffect(() => {
    check('opened');
    const back = () => {
      if (document.visibilityState === 'visible') check('returned');
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
      // An answer that comes once the screen is gone is nobody's: the door is not told twice.
      sent.current += 1;
    };
  }, [check]);
  const waiting = checking !== undefined;
  return (
    <Page busy={waiting}>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid gap-8">
          <h1 className="text-title sm:text-title-lg">{said.title}</h1>
          <p className="text-body-sm text-ink-soft">{said.intro}</p>
          <p className="text-body-sm text-ink-soft">{said.opening}</p>
        </div>
        <div className="grid grid-cols-1 gap-8">
          <Button
            variant="secondary"
            loading={checking === 'pressed'}
            onClick={() => {
              check('pressed');
            }}
          >
            {said.again}
          </Button>
          <div className="grid">
            <LineLink href="/demo">{said.back}</LineLink>
            <BackLink />
          </div>
        </div>
      </Card>
      <section aria-labelledby={heading}>
        <Card className="grid grid-cols-1 gap-16">
          <h2 id={heading} className="text-title-sm">
            {said.emails}
          </h2>
          {!emails && !failed && (
            // An email in grey: an address, a line under it, and the room of its link.
            <div aria-hidden className="grid gap-4">
              <p>
                <Bar>{said.anAddress}</Bar>
              </p>
              <p className="text-body-sm">
                <Bar>{said.kind.invitation}</Bar>
              </p>
              <div className="h-control-dense" />
            </div>
          )}
          {/* What Check again led to, said to a screen reader as it comes: how many emails, or,
              for everybody to read, that the inbox could not be loaded. */}
          <p role="status" className={failed ? 'text-body-sm text-ink-soft' : 'sr-only'}>
            {/* Nothing while a press is answered, so that the same count is said again after it. */}
            {checking !== 'pressed' &&
              (failed ? said.notLoaded : emails && said.count(emails.length))}
          </p>
          {emails?.length === 0 && !failed && <EmptyState>{said.empty}</EmptyState>}
          {emails && emails.length > 0 && (
            <ul aria-labelledby={heading} className="grid grid-cols-1 divide-y divide-line">
              {emails.map((email) => (
                <Email key={'id' in email ? email.id : email.link} email={email} />
              ))}
            </ul>
          )}
        </Card>
      </section>
    </Page>
  );
}
