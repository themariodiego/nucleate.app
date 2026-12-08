import type { Rank } from '@nucleate/shared/rank';
import { useLayoutEffect, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { rankWords as words, text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { PillChoice } from '../ui/pill-choice';
import { waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { useMemberRows } from '../use-member-rows';
import { rankApi } from './rank-api';
import { RankWeeks, waitingWeeks } from './rank-weeks';

const titleType = 'text-title sm:text-title-lg';
type Guard = ReturnType<typeof useMemberRows<Rank>>['guard'];

/** The member's choice while Rank is asked for: the choice's own layout, in grey. */
const waitingChoice = (
  <div aria-hidden className="grid grid-cols-1 gap-8">
    {waitingLine(words.choice)}
    <div className="flex flex-wrap gap-8">
      {Object.values(words.choices).map(({ name }) => (
        <div
          key={name}
          className="inline-flex h-control-dense items-center rounded-control bg-line px-16 text-body-sm"
        >
          <span className="invisible">{name}</span>
        </div>
      ))}
    </div>
    {waitingLine(words.choiceHint['opt-out'])}
  </div>
);

/**
 * The member's own choice, on Rank or off it, under the chapter's setting; where Rank is off, that
 * it is. A choice is saved as it is made: one is sent at a time, in the order made, and the last
 * is what is kept. One the server did not save gives way to the choice it keeps, with the keyboard
 * on that, and says whether it was refused or got no answer.
 */
function YourChoice({ rank, guard }: { rank: Rank; guard: Guard }) {
  const { chapter, member } = useMe();
  const showToast = useToast();
  const [chosen, setChosen] = useState<boolean>();
  const latest = useRef(0);
  const sending = useRef(Promise.resolve());
  const group = useRef<HTMLDivElement>(null);
  const [reverted, setReverted] = useState(0);
  useLayoutEffect(() => {
    const radios = group.current;
    if (!reverted || !radios?.contains(document.activeElement)) return;
    radios.querySelector<HTMLInputElement>('input:checked')?.focus();
  }, [reverted]);
  if (rank.leaderboard === 'off') return <p className="text-body-sm">{words.off(chapter.name)}</p>;

  function choose(takingPart: boolean) {
    const order = ++latest.current;
    setChosen(takingPart);
    sending.current = sending.current.then(async () => {
      if (order !== latest.current) return;
      // Sent only for the member Rank was verified for, and shown only while that still holds.
      const ticket = guard.ticket();
      try {
        if (!ticket) return;
        const data = await rankApi.choose(chapter.slug, member.id, takingPart);
        if (ticket.update({ memberId: data.memberId, data }))
          showToast({ message: takingPart ? words.joined : words.left });
      } catch (error) {
        if (!ticket?.current()) return;
        if (requiresAccessCheck(error)) guard.deny(error);
        else showToast({ message: wasAnswered(error) ? words.notSaved : words.noAnswer });
        setReverted((times) => times + 1);
      } finally {
        if (order === latest.current) setChosen(undefined);
      }
    });
  }
  const leaderboard = rank.leaderboard;
  return (
    <div ref={group}>
      <PillChoice
        name="rank"
        label={words.choice}
        hint={words.choiceHint[leaderboard]}
        value={(chosen ?? rank.listed) ? 'in' : 'out'}
        options={words.choices}
        onChange={(choice) => {
          choose(choice === 'in');
        }}
      />
    </div>
  );
}

/**
 * `/<chapter>/rank`: Rank, the week's board (story 8.2). Its rule in one sentence, the member's
 * own choice, and this week's board and last week's. Who is listed and what each is told is the
 * server's: a member who is not listed is told their own XP alone.
 */
export function RankScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const loaded = useMemberRows(chapter.slug, member.id, rankApi.read);
  const rank = loaded.state === 'ready' ? loaded.data : undefined;
  return (
    <>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...heading} className={titleType}>
            {text.places.rank.name}
          </h1>
          {loaded.state === 'loading' ? (
            <div aria-hidden>{waitingLine(words.rules)}</div>
          ) : (
            <p className="text-body-sm text-ink-soft">{words.rules}</p>
          )}
        </div>
        {loaded.state === 'loading' && (
          <>
            {waitingChoice}
            <span className="sr-only">{text.load.waiting}</span>
          </>
        )}
        {rank && <YourChoice rank={rank} guard={loaded.guard} />}
        {loaded.state === 'refused' && <NotLoaded says={words.failed} retry={loaded.retry} />}
      </Card>
      {loaded.state === 'loading' && waitingWeeks}
      {rank && <RankWeeks rank={rank} chapter={chapter.slug} />}
    </>
  );
}
