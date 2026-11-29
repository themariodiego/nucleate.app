import {
  dayOf,
  timeOfDay,
  timeZoneOrDevice,
  type Award,
  type Feed,
  type FeedItem,
} from '@nucleate/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { FeedActions } from './feed-actions';
import { api, photoAt, useAnswer } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { Bar } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';

const words = text.feed;

/** A task's title in a sentence, leading to the task. */
function TaskLink({ task }: { task: { id: string; title: string } }) {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/task/$id"
      params={{ chapter: chapter.slug, id: task.id }}
      state={{ pressed: true }}
      className={inSentence}
    >
      {task.title}
    </Link>
  );
}

function News({ item }: { item: FeedItem }) {
  const { chapter } = useMe();
  if (item.kind === 'task')
    return (
      <>
        {words.finished(item.by.name)} “<TaskLink task={item.task} />”{words.after(item.xp)}
      </>
    );
  const person = item.kind === 'member';
  const link = (
    <Link
      to={person ? '/$chapter/people/$id' : '/$chapter/publications/$id'}
      params={{ chapter: chapter.slug, id: item.subject.id }}
      state={{ pressed: true }}
      className={inSentence}
    >
      {item.subject.title}
    </Link>
  );
  if (person)
    return (
      <>
        {link}
        {words.joined}
      </>
    );
  return (
    <>
      {(item.kind === 'event' ? words.published : words.shared)(item.by.name)} “{link}”.
    </>
  );
}

function Finished({ item, zone }: { item: FeedItem; zone: string }) {
  const { chapter } = useMe();
  const at = new Date(item.at);
  return (
    <li className="flex gap-8 py-16 first:pt-0 last:pb-0">
      <Avatar size="small" name={item.by.name} src={photoAt(chapter.slug, item.by.photo)} alt="" />
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 self-center">
        <p className="leading-reading wrap-anywhere">
          <News item={item} />
        </p>
        <p className="text-body-sm text-ink-soft">
          <time dateTime={item.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
        </p>
        <FeedActions item={item} />
      </div>
    </li>
  );
}

/** One of the reader's own awards: the XP with what earned it, the task's title leading to the task. */
function Earned({ award }: { award: Award }) {
  return (
    <li className="text-body-sm leading-reading wrap-anywhere">
      {words.earned[award.kind](award.xp)} “<TaskLink task={award.task} />
      ”.
    </li>
  );
}

/**
 * The card while the feed is on its way: its title and the member's XP in grey over the room of
 * the empty state, with the line that parts the member's XP from the chapter's work, so that a
 * chapter with nothing finished yet sees nothing move when the answer comes. The chapter's shell
 * draws the same shape, unseen, while it asks who the member is (`feedWaitingShape`): that copy is
 * not busy itself, since the shell's main content says so for everything in it, and a screen's one
 * busy card is the one that is really on its way.
 */
const waitingCard = (busy: boolean) => (
  <Card aria-busy={busy || undefined} className="grid grid-cols-1 gap-16">
    <p aria-hidden className="border-b border-line pb-16 text-body-sm">
      <Bar>{words.yourXp(0)}</Bar>
    </p>
    <p aria-hidden className="text-title-sm">
      <Bar>{words.title}</Bar>
    </p>
    <p aria-hidden className="text-body-sm">
      <Bar>{words.none}</Bar>
    </p>
    <p className="sr-only">{text.load.waiting}</p>
  </Card>
);
export const feedWaiting = waitingCard(true);
export const feedWaitingShape = waitingCard(false);

function FeedList({ first, zone }: { first: Feed; zone: string }) {
  const { chapter } = useMe();
  const [items, setItems] = useState(first.items);
  const [next, setNext] = useState(first.next);
  const [status, setStatus] = useState<'ready' | 'loading' | 'failed'>('ready');
  const list = useRef<HTMLUListElement>(null);
  const focusAt = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (focusAt.current === undefined) return;
    list.current?.children[focusAt.current]?.querySelector('a')?.focus();
    focusAt.current = undefined;
  }, [items]);
  const button = useRef<HTMLButtonElement>(null);
  const requested = useRef<string | null>(null);
  const load = useCallback(async () => {
    if (!next || requested.current === next) return;
    requested.current = next;
    setStatus('loading');
    try {
      const older = await api.olderFeed(chapter.slug, next);
      // Check focus when the answer arrives. A reader who moved on during a request keeps their place.
      if (button.current && document.activeElement === button.current && older.items.length) {
        focusAt.current = list.current?.childElementCount;
      }
      setItems((shown) => [...shown, ...older.items]);
      setNext(older.next);
      setStatus('ready');
    } catch {
      requested.current = null;
      setStatus('failed');
    }
  }, [next, chapter.slug]);
  useEffect(() => {
    if (!button.current || status !== 'ready' || !next) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void load();
    });
    observer.observe(button.current);
    return () => {
      observer.disconnect();
    };
  }, [load, status, next]);
  if (!items.length) return <p className="text-body-sm text-ink-soft">{words.none}</p>;
  return (
    <>
      <ul ref={list} aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
        {items.map((item) => (
          <Finished key={item.id} item={item} zone={zone} />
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
            variant="quiet"
            dense
            ref={button}
            loading={status === 'loading'}
            onClick={() => void load()}
          >
            {status === 'failed' ? text.load.retry : words.more}
          </Button>
        </div>
      )}
    </>
  );
}

export function FeedCard() {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.feed(chapter.slug));
  const zone = timeZoneOrDevice(member.timeZone);
  const returning = useLocation({ select: ({ hash }) => hash === 'feed' });
  const onHeading = useCallback(
    (title: HTMLHeadingElement | null) => {
      if (!returning || !title) return;
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: 'start' });
    },
    [returning],
  );
  if (loaded.state === 'loading') return feedWaiting;
  return (
    <Card className="grid grid-cols-1 gap-16">
      {loaded.state === 'ready' && (
        <div className="grid grid-cols-1 gap-8 border-b border-line pb-16">
          <p className="text-body-sm">{words.yourXp(loaded.data.xp)}</p>
          {loaded.data.mine.length > 0 && (
            <ul aria-label={words.yourAwards} className="grid grid-cols-1 gap-4">
              {loaded.data.mine.map((award) => (
                <Earned key={award.id} award={award} />
              ))}
            </ul>
          )}
        </div>
      )}
      <h2 id="feed" ref={onHeading} tabIndex={-1} className="justify-self-start text-title-sm">
        {words.title}
      </h2>
      {loaded.state === 'refused' ? (
        <NotLoaded says={words.notLoaded} retry={loaded.retry} />
      ) : (
        <FeedList first={loaded.data} zone={zone} />
      )}
    </Card>
  );
}
