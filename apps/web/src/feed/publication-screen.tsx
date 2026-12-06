import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useContext, useState } from 'react';
import { api, refusalOf, responseStatus } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { giveKeyboardTo, keyboardIsOnPage } from '../ui/keyboard';
import { useTabMember } from '../use-tab-member';
import { MemberChanged } from '../ui/member-changed';
import { RecordResourceReady } from '../ui/member-focus';
import { VerifiedPanel } from '../ui/verified-panel';
import { waitingLine } from '../ui/skeleton';
import { titleLink } from '../ui/title-link';
import type { usePublicationLayout } from './publication-layout';

export function PublicationScreen({
  id,
  layout,
}: {
  id: string;
  layout: ReturnType<typeof usePublicationLayout>;
}) {
  const { chapter, member } = useMe();
  const read = useCallback(
    (slug: string, expected: string) => api.publication(slug, id, expected),
    [id],
  );
  const { card, height, measure } = layout;
  const { state, guard } = useTabMember(chapter.slug, member.id, read, measure);
  const onAttach = useContext(RecordResourceReady);
  const [retried, setRetried] = useState(false);
  const { ref: takeKeyboard, tabIndex } = useTitleTakesKeyboard(
    retried || state.kind === 'refused',
  );
  const onTitle = useCallback(
    (title: HTMLHeadingElement | null) => {
      if (keyboardIsOnPage()) takeKeyboard(title);
    },
    [takeKeyboard],
  );
  const words = text.feed;
  let fallback = (
    <Card aria-busy style={{ height }}>
      {height === undefined ? (
        <div aria-hidden className="grid grid-cols-1 gap-16">
          {waitingLine(words.publicationMissing, 'text-title sm:text-title-lg')}
          {waitingLine(words.published(text.home.title), 'text-body-sm max-sm:min-h-two-lines')}
          {waitingLine(text.home.checkAddress, 'leading-reading max-sm:min-h-two-lines')}
        </div>
      ) : (
        <p aria-hidden className="sticky top-16 text-body-sm text-ink-soft">
          {text.load.waiting}
        </p>
      )}
    </Card>
  );
  if (
    state.kind === 'changed' ||
    (state.kind === 'refused' && responseStatus(state.error) === 401)
  ) {
    fallback = (
      <Card>
        <MemberChanged heading error={state.kind === 'refused' ? state.error : undefined} />
      </Card>
    );
  } else if (state.kind === 'refused') {
    // A missing publication and a lost membership both answer 404. The guard checks
    // chapter access separately, so a member can still return to their feed for a missing item.
    const missing = refusalOf(state.error) === 'not-found';
    fallback = (
      <Card className="grid grid-cols-1 justify-items-start gap-16">
        <h1 ref={onTitle} tabIndex={tabIndex} className="text-title sm:text-title-lg">
          {missing ? words.publicationMissing : words.publicationFailed}
        </h1>
        {missing ? (
          <Link
            to="/$chapter/$place"
            params={{ chapter: chapter.slug, place: 'home' }}
            hash="feed"
            className={titleLink}
          >
            {words.backToFeed}
          </Link>
        ) : (
          <Button
            variant="secondary"
            onClick={() => {
              giveKeyboardTo(null);
              setRetried(true);
              guard.check();
            }}
          >
            {text.load.retry}
          </Button>
        )}
      </Card>
    );
  }
  return (
    <>
      <p role="status" className="sr-only">
        {state.kind === 'checking' && text.load.waiting}
      </p>
      <VerifiedPanel
        key={chapter.slug + ':' + member.id + ':' + id}
        data={state.kind === 'ready' ? state.data : undefined}
        ticket={guard.ticket}
        onAttach={onAttach}
        fallback={fallback}
      >
        {({ title, body, by, at, kind, scheduled }) => {
          const moment = new Date(at);
          const zone = timeZoneOrDevice(member.timeZone);
          return (
            <Card ref={card} className="grid grid-cols-1 gap-16">
              <h1
                ref={onTitle}
                tabIndex={tabIndex}
                className="text-title wrap-anywhere sm:text-title-lg"
              >
                {title}
              </h1>
              <p className="text-body-sm wrap-anywhere text-ink-soft">
                {(kind === 'event' ? words.published : words.shared)(by.name)} ·{' '}
                <time dateTime={at}>{text.when(dayOf(moment, zone), timeOfDay(moment, zone))}</time>
              </p>
              <p className="leading-reading whitespace-pre-wrap wrap-anywhere">{body}</p>
              {scheduled && (
                <Link
                  className={titleLink}
                  to="/$chapter/events/$id"
                  params={{ chapter: chapter.slug, id }}
                  state={{ pressed: 'ifUnclaimed' }}
                >
                  {text.events.details}
                </Link>
              )}
            </Card>
          );
        }}
      </VerifiedPanel>
    </>
  );
}
