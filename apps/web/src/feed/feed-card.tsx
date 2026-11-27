import { dayOf, timeOfDay, timeZoneOrDevice, type FeedItem } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { api, photoAt, useAnswer } from '../api';
import { Bar, NotLoaded } from '../home-screen';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Card } from '../ui/card';
import { inSentence } from '../ui/title-link';

const words = text.feed;

/**
 * One piece of finished work, as a row of the feed: the avatar of whoever did it, 32 pixels, and
 * beside it a sentence with the task's title in it as a link (`title`) and what it earned, and
 * under the sentence when it was approved, on the reader's own clock.
 */
export function FeedRow({
  item,
  title,
  photo,
  zone,
}: {
  item: Omit<FeedItem, 'id' | 'task'>;
  title: ReactNode;
  /** Where the photo is shown from, or nothing for the letters. */
  photo: string | undefined;
  zone: string;
}) {
  const at = new Date(item.at);
  return (
    <li className="flex gap-8 py-16 first:pt-0 last:pb-0">
      <Avatar size="small" name={item.by.name} src={photo} alt="" />
      <div className="grid min-w-0 grid-cols-1 gap-4 self-center">
        <p className="leading-reading wrap-anywhere">
          {words.finished(item.by.name)} “{title}”{words.after(item.xp)}
        </p>
        <p className="text-body-sm text-ink-soft">
          <time dateTime={item.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
        </p>
      </div>
    </li>
  );
}

/** One piece of finished work, with the task's title leading to the task. */
function Finished({ item, zone }: { item: FeedItem; zone: string }) {
  const { chapter } = useMe();
  return (
    <FeedRow
      item={item}
      zone={zone}
      photo={photoAt(chapter.slug, item.by.photo)}
      title={
        <Link
          to="/$chapter/task/$id"
          params={{ chapter: chapter.slug, id: item.task.id }}
          state={{ pressed: true }}
          className={inSentence}
        >
          {item.task.title}
        </Link>
      }
    />
  );
}

/**
 * The card while the feed is on its way: its title and the member's XP in grey over the room of
 * the empty state, so that a chapter with nothing finished yet sees nothing move when the answer
 * comes. The chapter's shell draws the same shape, unseen, while it asks who the member is
 * (`feedWaitingShape`): that copy is not busy itself, since the shell's main content says so for
 * everything in it, and a screen's one busy card is the one that is really on its way.
 */
const waitingCard = (busy: boolean) => (
  <Card aria-busy={busy || undefined} className="grid grid-cols-1 gap-16">
    <p aria-hidden className="text-title-sm">
      <Bar>{words.title}</Bar>
    </p>
    <p aria-hidden className="text-body-sm">
      <Bar>{words.yourXp(0)}</Bar>
    </p>
    <p aria-hidden className="text-body-sm">
      <Bar>{words.none}</Bar>
    </p>
    <p className="sr-only">{text.load.waiting}</p>
  </Card>
);
export const feedWaiting = waitingCard(true);
export const feedWaitingShape = waitingCard(false);

/**
 * The chapter's finished work, on Home (story 3.5, answer A4): the member's own XP so far, which is
 * the sum of their ledger, and under it who finished what, for how much XP, newest first, each
 * leading to the task. The small real feed that stands in for Epic 4's, which adds its other kinds.
 */
export function FeedCard() {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.feed(chapter.slug));
  const zone = timeZoneOrDevice(member.timeZone);
  if (loaded.state === 'loading') return feedWaiting;
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h2 className="text-title-sm">{words.title}</h2>
      {loaded.state === 'refused' && <NotLoaded says={words.notLoaded} retry={loaded.retry} />}
      {loaded.state === 'ready' && (
        <>
          <p className="text-body-sm">{words.yourXp(loaded.data.xp)}</p>
          {loaded.data.items.length === 0 ? (
            <p className="text-body-sm text-ink-soft">{words.none}</p>
          ) : (
            <ul aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
              {loaded.data.items.map((item) => (
                <Finished key={item.id} item={item} zone={zone} />
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}
