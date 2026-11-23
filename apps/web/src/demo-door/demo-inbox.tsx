import { demoInboxSchema, timeOfDay, type DemoInbox as Emails } from '@nucleate/shared';
import { useEffect, useId } from 'react';
import { ask, useAnswer } from '../api';
import { Bar } from '../home-screen';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Page } from '../ui/page';
import { LineLink } from './demo-link';
import { words } from './words';

const said = words.inbox;
const inbox = async () => demoInboxSchema.parse(await (await ask('/api/demo/inbox')).json());

/** One email: to whom, what it is and when, and its link, whose name says whose it is. */
function Email({ email: { to, kind, link, sentAt } }: { email: Emails[number] }) {
  return (
    <li className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
      <span className="break-words">{to}</span>
      <span className="text-body-sm text-ink-soft">
        {said.kind[kind]} · <time dateTime={sentAt}>{timeOfDay(new Date(sentAt))}</time>
      </span>
      <LineLink href={link}>
        {said.open[kind]}
        <span className="sr-only">{said.to(to)}</span>
      </LineLink>
    </li>
  );
}

/**
 * The demo inbox, a part of the demo page (answer A20): the emails the preview would have sent to
 * demo addresses, each with the link it carries. The door has let this browser in before it is
 * drawn. `onShut` is called when the server refuses it all the same, because the code has changed.
 *
 * What asks and leads away stands in the first card, above the list, so that nothing a person
 * presses moves when the list comes, grows or empties.
 */
export function DemoInbox({ onShut }: { onShut: () => void }) {
  const emails = useAnswer(inbox);
  const heading = useId();
  const shut = emails.state === 'refused' && emails.refusal === 'signed-out';
  // Told once, when the refusal comes, and not again each time the door is drawn anew: the door
  // then draws the code's form in this screen's place.
  useEffect(() => {
    if (shut) onShut();
  }, [shut]);
  const waiting = emails.state === 'loading' || shut;
  const failed = emails.state === 'refused' && !shut;
  return (
    <Page busy={waiting}>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid gap-8">
          <h1 className="text-title sm:text-title-lg">{said.title}</h1>
          <p className="text-body-sm text-ink-soft">{said.intro}</p>
        </div>
        <div className="grid grid-cols-1 gap-8">
          <Button variant="secondary" loading={emails.state === 'loading'} onClick={emails.retry}>
            {said.again}
          </Button>
          <LineLink href="/demo">{said.back}</LineLink>
        </div>
      </Card>
      <section aria-labelledby={heading}>
        <Card className="grid grid-cols-1 gap-16">
          <h2 id={heading} className="text-title-sm">
            {said.emails}
          </h2>
          {waiting && (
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
            {failed && said.notLoaded}
            {emails.state === 'ready' && said.count(emails.data.length)}
          </p>
          {emails.state === 'ready' && emails.data.length === 0 && (
            <EmptyState>{said.empty}</EmptyState>
          )}
          {emails.state === 'ready' && emails.data.length > 0 && (
            <ul aria-labelledby={heading} className="grid grid-cols-1 divide-y divide-line">
              {emails.data.map((email) => (
                <Email key={email.link} email={email} />
              ))}
            </ul>
          )}
        </Card>
      </section>
    </Page>
  );
}
