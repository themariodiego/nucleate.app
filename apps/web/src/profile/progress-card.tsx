import {
  levelOf,
  milestones,
  progressSchema,
  type Milestone,
  type Progress,
} from '@nucleate/shared/progress';
import { Check, Circle } from 'lucide-react';
import { useRef } from 'react';
import { ask } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { progressWords as words } from '../text/progress';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { NotLoaded } from '../ui/not-loaded';
import { waitingBlock, waitingLine } from '../ui/skeleton';
import { Stat } from '../ui/stat';
import { useMemberRows } from '../use-member-rows';

/** The member's own progress (story 8.3), read for the member the tab was opened as. */
const readProgress = async (chapter: string, member: string) =>
  progressSchema.parse(
    await (
      await ask(`/api/c/${chapter}/progress`, 'GET', undefined, { 'X-Expected-Member': member })
    ).json(),
  );

/** The way from a level's start to the next's, filled as far as the member has come. */
export function LevelBar({ xp }: { xp: number }) {
  const { level, from, next } = levelOf(xp);
  const reached = next === null ? 1 : Math.max(0, xp - from) / (next - from);
  const fill = (
    <div
      className="h-full rounded-control bg-accent"
      style={{ width: `${Math.round(reached * 100)}%` }}
    />
  );
  // At the top level there is no way left: the bar is full, and the sentence under it says so.
  if (next === null)
    return (
      <div aria-hidden className="h-8 overflow-hidden rounded-control bg-line">
        {fill}
      </div>
    );
  return (
    <div
      role="progressbar"
      aria-label={words.toward(level + 1)}
      aria-valuemin={from}
      aria-valuemax={next}
      aria-valuenow={Math.max(from, xp)}
      className="h-8 overflow-hidden rounded-control bg-line"
    >
      {fill}
    </div>
  );
}

/** One milestone, earned or not yet, with a mark that is a shape and a word, never a colour alone. */
export function MilestoneRow({
  milestone,
  earned,
  tasks,
}: {
  milestone: Milestone;
  earned: boolean;
  tasks: number;
}) {
  const state = earned
    ? words.earned
    : milestone === 'ten-tasks'
      ? words.tasksSoFar(tasks)
      : words.notYet;
  return (
    <li className="flex items-center gap-12">
      <Icon icon={earned ? Check : Circle} />
      <div className="grid min-w-0">
        <p className="text-body">{words.named[milestone]}</p>
        <p className="text-body-sm text-ink-soft">{state}</p>
      </div>
    </li>
  );
}

/** A figure and its sentence, one of the card's parts. */
const part = 'grid grid-cols-1 gap-12';
/** The streak's sentence keeps the room of two lines, the longest it takes, in every state. */
const streakSentence = 'text-body-sm min-h-two-lines';

/** The level, the streak and the milestones, as the member is told them. */
function ProgressParts({ progress }: { progress: Progress }) {
  const { level, next } = levelOf(progress.xp);
  const { weeks, thisWeek } = progress.streak;
  return (
    <>
      <div role="group" aria-label={words.level} className={part}>
        <Stat figure={String(level)} label={words.level} />
        <LevelBar xp={progress.xp} />
        <p className="text-body-sm">
          {next === null ? words.top : words.toNext(text.xp(next - progress.xp), level + 1)}
        </p>
      </div>
      <div role="group" aria-label={words.streakName} className={part}>
        <Stat figure={String(weeks)} label={words.streak(weeks)} />
        <p className={streakSentence}>
          {thisWeek ? words.counts : weeks > 0 ? words.keepsIt : words.startsIt}
        </p>
      </div>
      <div className={part}>
        <h3 className="text-title-sm">{words.milestones}</h3>
        <ul aria-label={words.milestones} className={part}>
          {milestones.map((milestone) => (
            <MilestoneRow
              key={milestone}
              milestone={milestone}
              earned={progress.milestones.includes(milestone)}
              tasks={progress.tasks}
            />
          ))}
        </ul>
      </div>
    </>
  );
}

/**
 * The parts while they are asked for: their own layout, in grey, with the words of a member who
 * has nothing yet. Every part has one height whatever it holds, so each takes the room of what
 * replaces it and nothing moves when the answer comes.
 */
const waiting = (
  <>
    <div aria-hidden className={part}>
      <div className="grid gap-4">
        {waitingLine('1', 'text-display')}
        {waitingLine(words.level)}
      </div>
      {waitingBlock('h-8 rounded-control')}
      {waitingLine(words.toNext('50', 2))}
    </div>
    <div aria-hidden className={part}>
      <div className="grid gap-4">
        {waitingLine('0', 'text-display')}
        {waitingLine(words.streak(0))}
      </div>
      {waitingLine(words.startsIt, streakSentence)}
    </div>
    <div aria-hidden className={part}>
      {waitingLine(words.milestones, 'text-title-sm')}
      <div className={part}>
        {milestones.map((milestone) => (
          <div key={milestone} className="flex items-center gap-12">
            {waitingBlock('size-16 rounded-control')}
            <div className="grid">
              {waitingLine(words.named[milestone], 'text-body')}
              {waitingLine(words.notYet)}
            </div>
          </div>
        ))}
      </div>
    </div>
  </>
);

/**
 * A member's own progress on their profile (story 8.3): their level from all the XP they hold and
 * the way to the next, their streak of weeks, and their milestones. The server tells it to them
 * alone, and the card says so. Its title and line stand from the start; the rest waits in grey.
 */
export function ProgressCard() {
  const { chapter, member } = useMe();
  const loaded = useMemberRows(chapter.slug, member.id, readProgress);
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h2 ref={title} tabIndex={-1} className="text-title-sm">
          {words.title}
        </h2>
        <p className="text-body-sm text-ink-soft">{words.onlyYou}</p>
      </div>
      {loaded.state === 'loading' && (
        <>
          <span className="sr-only">{text.load.waiting}</span>
          {waiting}
        </>
      )}
      {loaded.state === 'ready' && <ProgressParts progress={loaded.data} />}
      {loaded.state === 'refused' && (
        <NotLoaded says={words.failed} retry={loaded.retry} returnFocus={title} />
      )}
    </Card>
  );
}
