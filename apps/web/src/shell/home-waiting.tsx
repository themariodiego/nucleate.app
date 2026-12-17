import { homeWords, text } from '../text';
import { Card } from '../ui/card';
import { Bar, waitingBlock, waitingLine } from '../ui/skeleton';

/** Skeleton for the Start session section inside Card 0 (used both by the shell and while covered). */
export const startSessionWaiting = (
  <div aria-hidden className="grid grid-cols-1 gap-24 border-t border-line pt-24">
    <div className="grid gap-8">
      {waitingLine(homeWords.working)}
      {waitingBlock('h-control rounded-field')}
      {waitingLine(homeWords.seen(true), 'text-body-sm max-sm:min-h-two-lines')}
    </div>
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <div className="inline-flex h-control items-center rounded-control bg-line px-24 text-body">
        <span className="invisible">{homeWords.start}</span>
      </div>
    </div>
  </div>
);

/** Skeleton for the calm What's new row inside Card 0 (matches 44px dense row height). */
export const whatsNewWaiting = (
  <div aria-hidden className="flex items-center justify-between gap-12 border-t border-line pt-16">
    <div className="flex min-h-control-dense min-w-0 flex-1 items-center">
      {waitingLine(homeWords.whatsNew('Updates without losing your place'))}
    </div>
    <div className="inline-flex min-h-control-dense shrink-0 items-center rounded-control bg-line px-12 text-body-sm">
      <span className="invisible">{homeWords.dismiss}</span>
    </div>
  </div>
);

/** Card 0 while Home is loading: title, two-line identity slot, What's new line and Start session. */
export function WaitingForHomeStart({
  busy,
  whatsNew = true,
}: {
  busy?: boolean;
  whatsNew?: boolean;
}) {
  return (
    <Card aria-busy={busy} className="grid grid-cols-1 gap-24">
      <div aria-hidden className="grid grid-cols-1 gap-8">
        {waitingLine(text.home.title, 'text-title sm:text-title-lg')}
        <p className="min-h-two-lines text-body" />
      </div>
      {whatsNew && whatsNewWaiting}
      {startSessionWaiting}
      {busy && <p className="sr-only">{text.load.waiting}</p>}
    </Card>
  );
}

/** Skeleton for the three My week stat cells inside Card 1. */
export const weekStatsWaiting = (
  <div aria-hidden className="grid grid-cols-3 gap-12">
    <div className="grid content-start gap-4">
      {waitingLine('0', 'text-title-sm sm:text-title tabular-nums')}
      {waitingLine(homeWords.week.xp)}
    </div>
    <div className="grid content-start gap-4">
      {waitingLine(homeWords.week.time(0), 'text-title-sm sm:text-title tabular-nums')}
      {waitingLine(homeWords.week.ofGoal(2))}
    </div>
    <div className="grid content-start gap-4">
      {waitingLine('0', 'text-title-sm sm:text-title tabular-nums')}
      {waitingLine(homeWords.week.tasksDone)}
    </div>
  </div>
);

/** Card 1 while My week is loading: matches the loaded card's header and three-stat grid. */
export function WaitingForHomeWeek({ busy }: { busy?: boolean }) {
  return (
    <Card aria-busy={busy} className="grid grid-cols-1 gap-16">
      <div aria-hidden className="flex flex-wrap items-center justify-between gap-8">
        {waitingLine(homeWords.week.title, 'text-title-sm')}
        <div className="inline-flex min-h-control-dense items-center text-body-sm">
          <Bar>{homeWords.week.fullWeek}</Bar>
        </div>
      </div>
      {weekStatsWaiting}
      {busy && <p className="sr-only">{text.load.waiting}</p>}
    </Card>
  );
}

/** Skeleton for the three hairline-separated sections of Card 2 (Up next). */
export const upNextBodyWaiting = (
  <div aria-hidden className="grid grid-cols-1 divide-y divide-line">
    <div className="grid grid-cols-1 justify-items-start pb-16">
      {waitingLine(homeWords.upNext.nextTask)}
      <div className="flex min-h-control-dense items-center py-8">
        <p className="flex items-center text-body max-sm:min-h-two-lines">
          <Bar>{homeWords.upNext.noTasks}</Bar>
        </p>
      </div>
      {waitingLine(homeWords.upNext.openTask('Thu 19 Nov'))}
    </div>
    <div className="grid grid-cols-1 justify-items-start py-16">
      {waitingLine(homeWords.upNext.nextEvent)}
      <div className="flex min-h-control-dense items-center py-8">
        <p className="flex items-center text-body max-sm:min-h-two-lines">
          <Bar>{homeWords.upNext.noEvents}</Bar>
        </p>
      </div>
      {waitingLine('Thu 19 Nov, 18:00')}
    </div>
    <div className="grid grid-cols-1 justify-items-start pt-16">
      {waitingLine(homeWords.upNext.workingNow)}
      <p className="mt-8 text-body-sm">
        <Bar>{homeWords.upNext.nobodyWorking}</Bar>
      </p>
    </div>
  </div>
);

/** Card 2 while Up next is loading: matches Next due task, Next event and Working now. */
export function WaitingForHomeUpNext({ busy }: { busy?: boolean }) {
  return (
    <Card aria-busy={busy} className="grid grid-cols-1 gap-16">
      <p aria-hidden className="text-title-sm">
        <Bar>{homeWords.upNext.title}</Bar>
      </p>
      {upNextBodyWaiting}
      {busy && <p className="sr-only">{text.load.waiting}</p>}
    </Card>
  );
}

/** The shell borrows the onboarding shape while it loads membership. Only the live card is busy. */
export function WaitingForOnboarding({ busy }: { busy?: boolean }) {
  const words = text.onboarding;
  return (
    <Card aria-busy={busy} className="grid grid-cols-1 gap-16">
      <div aria-hidden className="flex flex-wrap items-baseline justify-between gap-8">
        <p className="text-title-sm">
          <Bar>{words.title}</Bar>
        </p>
        <p className="text-body-sm">
          <Bar>{words.progress(0, 5)}</Bar>
        </p>
      </div>
      <div aria-hidden className="divide-y divide-line">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i}>
            <div className="flex min-h-control-dense items-center">
              <span className="h-16 w-2/3 rounded-field bg-line" />
            </div>
          </div>
        ))}
      </div>
      {busy && <p className="sr-only">{text.load.waiting}</p>}
    </Card>
  );
}

/** The card while the notifications are on their way; the chapter shell reserves the same shape. */
export function WaitingForNotifications({ busy }: { busy?: boolean }) {
  const words = text.notifications;
  return (
    <Card aria-busy={busy} className="grid grid-cols-1 gap-16">
      <p aria-hidden className="text-title-sm">
        <Bar>{words.title}</Bar>
      </p>
      <p aria-hidden className="text-body-sm">
        <Bar>{words.none}</Bar>
      </p>
      {busy && <p className="sr-only">{text.load.waiting}</p>}
    </Card>
  );
}

// The line of the member's XP is as high as the link beside it, a target of 44 pixels.
export const waitingXp = (
  <div aria-hidden className="border-b border-line pb-16 text-body-sm">
    <p className="flex min-h-control-dense items-center">
      <Bar>{text.feed.yourXp(0)}</Bar>
    </p>
  </div>
);

export const waitingNews = (
  <p aria-hidden className="text-body-sm">
    <Bar>{text.feed.none}</Bar>
  </p>
);

/** The chapter shell reserves the feed's room while it checks the membership. */
export const feedWaitingShape = (
  <Card className="grid grid-cols-1 gap-16">
    {waitingXp}
    <p aria-hidden className="text-title-sm">
      <Bar>{text.feed.title}</Bar>
    </p>
    {waitingNews}
  </Card>
);

/**
 * Home's six cards unseen: they take the room Home will take while the shell checks membership or
 * loads the lazy HomeScreen chunk, so nothing shifts vertically on cold load.
 */
export const homeWaiting = (
  <>
    <div aria-hidden className="invisible grid grid-cols-1 gap-16">
      <WaitingForHomeStart />
      <WaitingForHomeWeek />
      <WaitingForHomeUpNext />
      <WaitingForOnboarding />
      <WaitingForNotifications />
      {feedWaitingShape}
    </div>
    <p className="sr-only">{text.load.waiting}</p>
  </>
);
