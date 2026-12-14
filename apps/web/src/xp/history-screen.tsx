import { dayOf, timeOfDay, timeZoneOrDevice, type Award } from '@nucleate/shared';
import type { XpHistory } from '@nucleate/shared/xp-history';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { xpWords as words } from '../text/xp';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { useMemberRows } from '../use-member-rows';
import { AwardLine } from './award-line';
import { xpApi } from './xp-api';

type Guard = ReturnType<typeof useMemberRows<XpHistory>>['guard'];
const titleType = 'text-title sm:text-title-lg';
const readFirst = (chapter: string, member: string) => xpApi.history(chapter, member);

/**
 * The way back to Home, which leads here: a target of 44 pixels, in a line of its own. It leaves
 * with its page, so Home's title takes the keyboard.
 */
function BackToHome() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'home' }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.back}
    </Link>
  );
}

/** The history while it is asked for: the card's own shape, in grey, with the empty state's room. */
const waiting = (
  <Card aria-busy className="grid grid-cols-1 gap-8">
    <BackToHome />
    <div aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(text.feed.history, titleType)}
        {waitingLine(text.feed.yourXp(0), 'text-body')}
        {waitingLine(words.rules)}
      </div>
      <div className="grid justify-items-center gap-12 py-8 text-center">
        {waitingBlock('size-32 rounded-control')}
        {waitingLine(words.none, 'text-body-sm text-balance')}
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </Card>
);

/** One entry: what was earned and why, and under it when. */
function Entry({ award, zone }: { award: Award; zone: string }) {
  const at = new Date(award.at);
  return (
    <li className="grid grid-cols-1 gap-4 py-12 first:pt-0 last:pb-0">
      <p className="w-fit max-w-full leading-reading wrap-anywhere">
        <AwardLine award={award} />
      </p>
      <p className="text-body-sm text-ink-soft">
        <time dateTime={award.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
      </p>
    </li>
  );
}

/**
 * The entries, newest first, and under them the way to the ones before: a page at a time, each
 * asked for once, also by a double click. Older entries that could not be loaded leave the list as
 * it is, and can be asked for again. When the keyboard was on the button, it goes to the first
 * entry that came, since the button leaves with the last page.
 */
function Entries({ first, guard }: { first: XpHistory; guard: Guard }) {
  const { chapter, member } = useMe();
  const zone = timeZoneOrDevice(member.timeZone);
  const [older, setOlder] = useState<Award[]>([]);
  const [next, setNext] = useState(first.next);
  const [status, setStatus] = useState<'ready' | 'loading' | 'failed'>('ready');
  const list = useRef<HTMLUListElement>(null);
  const takesKeyboard = useRef<number>(undefined);
  useLayoutEffect(() => {
    const entry = list.current?.children[takesKeyboard.current ?? -1];
    takesKeyboard.current = undefined;
    if (!(entry instanceof HTMLElement)) return;
    entry.tabIndex = -1;
    entry.focus();
  }, [older]);

  async function load(pressed: HTMLElement) {
    // Asked as the member this history was verified for, and shown only while that still holds.
    const ticket = guard.ticket();
    if (!next || !ticket || status === 'loading') return;
    setStatus('loading');
    try {
      const page = await xpApi.history(chapter.slug, member.id, next);
      if (!ticket.current()) return;
      if (document.activeElement === pressed) takesKeyboard.current = list.current?.children.length;
      setOlder((shown) => [...shown, ...page.entries]);
      setNext(page.next);
      setStatus('ready');
    } catch (error) {
      if (!ticket.current()) return;
      if (requiresAccessCheck(error)) guard.deny(error);
      else setStatus('failed');
    }
  }

  const entries = [...first.entries, ...older];
  if (entries.length === 0) return <EmptyState>{words.none}</EmptyState>;
  return (
    <>
      <ul ref={list} aria-label={words.list} className="grid grid-cols-1 divide-y divide-line">
        {entries.map((award) => (
          <Entry key={award.id} award={award} zone={zone} />
        ))}
      </ul>
      {next && (
        <div className="grid justify-items-start gap-8">
          {status === 'failed' && (
            <p role="status" className="text-body-sm text-ink-soft">
              {words.olderFailed}
            </p>
          )}
          <Button
            variant="secondary"
            dense
            loading={status === 'loading'}
            {...oncePerGesture((pressed) => void load(pressed))}
          >
            {status === 'failed' ? text.load.retry : words.older}
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * `/<chapter>/xp`: a member's own XP history (story 8.1). Their XP, and every entry of their
 * ledger behind it, newest first, each with what earned it and when. All of it is the member's
 * alone: the address names nobody, and the server tells it to nobody else.
 */
export function XpHistoryScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const loaded = useMemberRows(chapter.slug, member.id, readFirst);
  if (loaded.state === 'loading') return waiting;
  const history = loaded.state === 'ready' ? loaded.data : undefined;
  return (
    <Card className="grid grid-cols-1 gap-8">
      <BackToHome />
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...heading} className={titleType}>
            {text.feed.history}
          </h1>
          {history && (
            <>
              <p className="w-fit text-body">{text.feed.yourXp(history.xp)}</p>
              <p className="text-body-sm text-ink-soft">{words.rules}</p>
            </>
          )}
        </div>
        {history ? (
          <Entries key={history.entries[0]?.id} first={history} guard={loaded.guard} />
        ) : (
          <NotLoaded says={words.failed} retry={loaded.retry} />
        )}
      </div>
    </Card>
  );
}
