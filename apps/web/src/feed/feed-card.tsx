import { dayOf, timeOfDay, timeZoneOrDevice, type Award, type FeedItem } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { api, photoAt, useAnswer } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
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

/**
 * One piece of finished work, as a row of the feed: the avatar of whoever did it, 32 pixels, and
 * beside it a sentence with the task's title in it as a link and what it earned, and under the
 * sentence when it was approved, on the reader's own clock.
 */
function Finished({ item, zone }: { item: FeedItem; zone: string }) {
  const { chapter } = useMe();
  const at = new Date(item.at);
  return (
    <li className="flex gap-8 py-16 first:pt-0 last:pb-0">
      <Avatar size="small" name={item.by.name} src={photoAt(chapter.slug, item.by.photo)} alt="" />
      <div className="grid min-w-0 grid-cols-1 gap-4 self-center">
        <p className="leading-reading wrap-anywhere">
          {words.finished(item.by.name)} “<TaskLink task={item.task} />”{words.after(item.xp)}
        </p>
        <p className="text-body-sm text-ink-soft">
          <time dateTime={item.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
        </p>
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
    <p aria-hidden className="text-title-sm">
      <Bar>{words.title}</Bar>
    </p>
    <p aria-hidden className="text-body-sm">
      <Bar>{words.yourXp(0)}</Bar>
    </p>
    <p aria-hidden className="border-t border-line pt-16 text-body-sm">
      <Bar>{words.none}</Bar>
    </p>
    <p className="sr-only">{text.load.waiting}</p>
  </Card>
);
export const feedWaiting = waitingCard(true);
export const feedWaitingShape = waitingCard(false);

/**
 * The chapter's finished work, on Home (story 3.5, answer A4): the member's own XP so far, which is
 * the sum of their ledger, with each of their awards under it and what earned it, so that no XP
 * of theirs is shown without its reason; and under a line who finished what, for how much XP,
 * newest first, each leading to the task. The small real feed that stands in for Epic 4's, which
 * adds its other kinds.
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
          <div className="grid grid-cols-1 gap-8">
            <p className="text-body-sm">{words.yourXp(loaded.data.xp)}</p>
            {loaded.data.mine.length > 0 && (
              <ul aria-label={words.yourAwards} className="grid grid-cols-1 gap-4">
                {loaded.data.mine.map((award) => (
                  <Earned key={award.id} award={award} />
                ))}
              </ul>
            )}
          </div>
          {loaded.data.items.length === 0 ? (
            <p className="border-t border-line pt-16 text-body-sm text-ink-soft">{words.none}</p>
          ) : (
            <ul
              aria-label={words.title}
              className="grid grid-cols-1 divide-y divide-line border-t border-line pt-16"
            >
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
