import { text } from '../text';
import { Card } from '../ui/card';
import { Bar } from '../ui/skeleton';
import { PlaceCard } from './places';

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
 * Home's four cards unseen: they take the room Home will take while the shell checks membership or
 * loads the lazy HomeScreen chunk, so nothing shifts vertically on cold load.
 */
export const homeWaiting = (
  <>
    <div aria-hidden className="invisible grid grid-cols-1 gap-16">
      <PlaceCard place="home" onFirstStep={() => undefined}>
        <p className="min-h-two-lines text-body" />
      </PlaceCard>
      <WaitingForOnboarding />
      <WaitingForNotifications />
      {feedWaitingShape}
    </div>
    <p className="sr-only">{text.load.waiting}</p>
  </>
);
