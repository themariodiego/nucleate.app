import { liveEvents } from '@nucleate/shared';
import type { Working } from '@nucleate/shared/focus';
import { photoAt, useLive } from '../api';
import { useMe } from '../shell/chapter';
import { focusWords, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { useMemberRows } from '../use-member-rows';
import { focusApi } from './focus-api';

const words = focusWords.workingNow;
const rowShape = 'flex items-start gap-12 py-12 first:pt-0 last:pb-0';

/** One member who is in a session: their photo, their name, and under it what they work on. */
function Row({
  chapter,
  working: { member, label },
}: {
  chapter: string;
  working: Working[number];
}) {
  return (
    <li className={rowShape}>
      <Avatar size="small" name={member.name} src={photoAt(chapter, member.photo)} alt="" />
      <div className="grid min-w-0 grid-cols-1">
        <p className="text-body-sm break-words">{member.name}</p>
        <p className="text-body-sm break-words text-ink-soft">{label}</p>
      </div>
    </li>
  );
}

/** The list while it is asked for: one row's shape, in grey. */
const waiting = (
  <>
    <div aria-hidden className={rowShape}>
      {waitingBlock('size-32 shrink-0 rounded-control')}
      <div className="grid min-w-0 grid-cols-1">
        {waitingLine(words.title)}
        {waitingLine(focusWords.working)}
      </div>
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

/**
 * Who else in the chapter is working now (story 7.3), under the form a session starts from: who,
 * and on what. Nothing of anybody's time is shown, because none is sent. The list is asked for
 * anew whenever the chapter's store says it changed, and when the tab's socket opened or came
 * back, so a session that starts, pauses or ends elsewhere is seen here without a reload; what is
 * shown stays until the new answer comes.
 */
export function WorkingNow() {
  const { chapter, member } = useMe();
  const loaded = useMemberRows(chapter.slug, member.id, focusApi.working);
  useLive(chapter.slug, {
    onEvent: (event) => {
      if (event === liveEvents.working) loaded.refresh();
    },
    onFirstOpen: loaded.refresh,
    onReopen: loaded.refresh,
  });
  return (
    <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-16">
      <h2 className="text-title-sm">{words.title}</h2>
      {loaded.state === 'loading' && waiting}
      {loaded.state === 'refused' && <NotLoaded says={words.failed} retry={loaded.retry} />}
      {loaded.state === 'ready' &&
        (loaded.data.length === 0 ? (
          <EmptyState>{words.none}</EmptyState>
        ) : (
          <ul aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
            {loaded.data.map((working) => (
              <Row key={working.member.id} chapter={chapter.slug} working={working} />
            ))}
          </ul>
        ))}
    </Card>
  );
}
