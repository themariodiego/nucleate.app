import { focusGoalHours } from '@nucleate/shared/focus';
import { useId, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { focusWords, text } from '../text';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { EmptyState } from '../ui/empty-state';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { useMemberRows } from '../use-member-rows';
import { focusApi } from './focus-api';
import { totalOf, WeekDays } from './week-days';

const words = focusWords.week;
const titleType = 'text-title sm:text-title-lg';
/** The goals a member chooses from: whole hours, each by its words. */
const goals = Object.fromEntries(
  Array.from({ length: focusGoalHours.most - focusGoalHours.least + 1 }, (_, more) => {
    const hours = focusGoalHours.least + more;
    return [String(hours), words.hours(hours)];
  }),
);

/** The week while it is asked for: the screen's own shape, in grey. */
const waiting = (
  <>
    <Card aria-busy>
      <div aria-hidden className="grid grid-cols-1 gap-24">
        {waitingLine(words.title, titleType)}
        <div className="grid gap-4">
          {waitingLine(words.soFar)}
          {waitingLine(words.time(0), 'text-title-lg')}
          {waitingLine(words.reached, 'text-body-sm max-lg:min-h-two-lines')}
        </div>
        <div className="grid max-w-form gap-8">
          {waitingLine(words.goal)}
          {waitingBlock('h-control-dense rounded-field')}
          {waitingLine(words.goalHint)}
        </div>
      </div>
      <span className="sr-only">{text.load.waiting}</span>
    </Card>
    {/* What the days hold is not known before the answer: the card has the empty state's room,
        the smaller of the two, and nothing stands under it to move when the tables come. */}
    <Card aria-hidden className="grid grid-cols-1 gap-16">
      {waitingLine(words.days, 'text-title-sm')}
      <div className="grid justify-items-center gap-12 py-8 text-center">
        {waitingBlock('size-32 rounded-control')}
        {waitingLine(words.none, 'text-body-sm text-balance')}
      </div>
    </Card>
  </>
);

/** How far the member is this week: their focus time against their goal, and what is left of it. */
function SoFar({ minutes, goalHours }: { minutes: number; goalHours: number }) {
  const label = useId();
  const left = goalHours * 60 - minutes;
  return (
    <div role="group" aria-labelledby={label} className="grid w-fit max-w-full gap-4">
      <p id={label} className="text-body-sm text-ink-soft">
        {words.soFar}
      </p>
      <p className="text-title-lg">{words.time(minutes)}</p>
      {/* One sentence takes the other's place: where either can take two lines, the room of two
          is kept, so that the goal's menu under it stands still as a goal is chosen. */}
      <p className="text-body-sm max-lg:min-h-two-lines">
        {words.ofGoal(goalHours)} {left > 0 ? words.toGo(left) : words.reached}
      </p>
    </div>
  );
}

/**
 * `/<chapter>/week`: a member's own week (story 7.4). Their weekly focus goal, which they set
 * here and which is saved as they choose it, their focus time this week against it, and this week
 * and the last, day by day. All of it is the member's alone: the server tells nobody else, and
 * the page says so where the goal is set.
 */
export function WeekScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const loaded = useMemberRows(chapter.slug, member.id, focusApi.week);
  const showToast = useToast();
  // The goal as the member chose it, until the server has answered: what the page shows at once.
  const [chosen, setChosen] = useState<number>();
  const latest = useRef(0);
  const sending = useRef(Promise.resolve());

  /**
   * Saves a goal as it is chosen. One is sent at a time, in the order chosen, and a choice that a
   * later one has taken the place of is not sent: the goal kept is the last one chosen. A choice
   * that could not be saved gives way to the goal that is kept, and says so.
   */
  function choose(hours: number) {
    const order = ++latest.current;
    setChosen(hours);
    sending.current = sending.current.then(async () => {
      if (order !== latest.current) return;
      const ticket = loaded.guard.ticket();
      try {
        // The week was taken from the screen meanwhile, as when its window is left: nothing is
        // sent for a member who is not verified, and the goal that is kept comes back with it.
        if (!ticket) return;
        const data = await focusApi.setGoal(chapter.slug, member.id, hours);
        if (ticket.update({ memberId: data.memberId, data }))
          showToast({ message: words.goalSaved });
      } catch (error) {
        if (!ticket?.current()) return;
        if (requiresAccessCheck(error)) loaded.guard.deny(error);
        else showToast({ message: words.goalNotSaved });
      } finally {
        if (order === latest.current) setChosen(undefined);
      }
    });
  }

  if (loaded.state !== 'ready')
    return loaded.state === 'loading' ? (
      waiting
    ) : (
      <Card className="grid grid-cols-1 gap-24">
        <h1 {...heading} className={titleType}>
          {words.title}
        </h1>
        <NotLoaded says={words.failed} retry={loaded.retry} />
      </Card>
    );
  const week = loaded.data;
  const goalHours = chosen ?? week.goalHours;
  const [thisWeek, lastWeek] = [totalOf(week.thisWeek), totalOf(week.lastWeek)];
  const nothingYet = [thisWeek, lastWeek].every(
    ({ focusMinutes, tasksDone, xp }) => focusMinutes === 0 && tasksDone === 0 && xp === 0,
  );
  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <h1 {...heading} className={titleType}>
          {words.title}
        </h1>
        <SoFar minutes={thisWeek.focusMinutes} goalHours={goalHours} />
        <div className="max-w-form">
          <Choice
            name="goal"
            label={words.goal}
            hint={words.goalHint}
            value={String(goalHours)}
            options={goals}
            onChange={(hours) => {
              choose(Number(hours));
            }}
          />
        </div>
      </Card>
      <Card className="grid grid-cols-1 gap-16">
        <h2 className="text-title-sm">{words.days}</h2>
        {nothingYet ? (
          <EmptyState>{words.none}</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-32 lg:grid-cols-2">
            <WeekDays name={words.thisWeek} days={week.thisWeek} today={week.today} />
            <WeekDays name={words.lastWeek} days={week.lastWeek} today={week.today} />
          </div>
        )}
      </Card>
    </>
  );
}
