import { dayOfDate, dayWithoutYear } from '@nucleate/shared';
import { formatHealthDuration, type ChapterHealth } from '@nucleate/shared/health';
import { useId, type ReactNode } from 'react';
import { useTitleTakesKeyboard } from '../shell/chapter';
import { healthWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { waitingButton, waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';

export const healthTitleType = 'w-fit max-w-full text-title sm:text-title-lg';

/** Skeleton reserving the exact card layout while Chapter health is loading. */
export const healthWaiting: ReactNode = (
  <div aria-busy="true" className="grid grid-cols-1 gap-24">
    <Card aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.title, healthTitleType)}
        {waitingLine(words.whatFor('Chapter'), 'w-fit max-w-form text-body-sm')}
      </div>
      <div className="justify-self-start">{waitingButton(words.exportCsv)}</div>
    </Card>
    <Card aria-hidden className="grid grid-cols-1 gap-24 sm:grid-cols-2">
      {[
        words.activeMembers.heading,
        words.onboarding.heading,
        words.timeToClaim.heading,
        words.timeInReview.heading,
      ].map((label) => (
        <div key={label} className="grid grid-cols-1 gap-8">
          {waitingLine(label, 'text-title-sm')}
          {waitingLine('3 of 5', 'text-display')}
          {waitingLine(words.timeToClaim.how(0), 'text-body-sm')}
        </div>
      ))}
    </Card>
    <Card aria-hidden className="grid grid-cols-1 gap-16">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.tasksPerWeek.heading, 'text-title-sm')}
        {waitingLine(words.tasksPerWeek.how('UTC', 'monday'), 'text-body-sm')}
      </div>
      <div className="grid grid-cols-1 divide-y divide-line">
        {[0, 1, 2, 3].map((row) => (
          <div
            key={row}
            className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4 py-12 first:pt-0 last:pb-0"
          >
            {waitingLine('Mon 7 Dec – Sun 13 Dec', 'text-body')}
            {waitingLine(words.tasksPerWeek.counts(2, 1), 'text-body-sm')}
          </div>
        ))}
      </div>
    </Card>
    <Card aria-hidden className="grid grid-cols-1 gap-16">
      <div className="grid grid-cols-1 gap-8">
        {waitingLine(words.events.heading, 'text-title-sm')}
        {waitingLine('80%', 'text-display')}
        {waitingLine(words.events.how, 'text-body-sm')}
      </div>
    </Card>
    <span className="sr-only">{text.load.waiting}</span>
  </div>
);

function MetricTile({
  heading,
  figure,
  detail,
  how,
  tone = 'ink',
}: {
  heading: string;
  figure: string;
  detail?: string | undefined;
  how: string;
  tone?: 'ink' | 'accent';
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid content-start gap-8">
      <h2 id={id} className="w-fit max-w-full text-title-sm">
        {heading}
      </h2>
      <p
        className={`w-fit max-w-full text-display ${tone === 'accent' ? 'text-accent-ink' : 'text-ink'}`}
      >
        {figure}
      </p>
      {detail && <p className="w-fit max-w-full text-body-sm text-ink">{detail}</p>}
      <p className="w-fit max-w-full text-body-sm text-ink-soft">{how}</p>
    </section>
  );
}

/** Ready view of Chapter health: six honest aggregate metrics, counting rules, and CSV export. */
export function HealthView({
  data,
  exporting,
  onExport,
}: {
  data: ChapterHealth;
  exporting: boolean;
  onExport: () => void;
}) {
  const headingProps = useTitleTakesKeyboard();
  const tasksHeadingId = useId();
  const eventsHeadingId = useId();

  const onboardingFigure =
    data.onboarding.enabledSteps === 0
      ? words.noSteps
      : data.onboarding.completionPercent === null
        ? words.noMembers
        : `${data.onboarding.completionPercent}%`;
  const claimFigure =
    data.timeToClaim.medianMinutes === null
      ? words.noData
      : formatHealthDuration(data.timeToClaim.medianMinutes);
  const reviewFigure =
    data.timeInReview.medianMinutes === null
      ? words.noData
      : formatHealthDuration(data.timeInReview.medianMinutes);
  const eventsFigure =
    data.events.attendancePercent !== null
      ? `${data.events.attendancePercent}%`
      : data.events.totalEvents > 0
        ? words.noSignups
        : words.noData;

  return (
    <div className="grid grid-cols-1 gap-24">
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...headingProps} className={healthTitleType}>
            {words.title}
          </h1>
          <p className="w-fit max-w-form text-body-sm text-ink-soft">
            {words.whatFor(data.chapterName)}
          </p>
        </div>
        <div className="grid justify-items-start">
          <Button variant="primary" loading={exporting} {...oncePerGesture(onExport)}>
            {words.exportCsv}
          </Button>
        </div>
      </Card>

      <Card className="grid grid-cols-1 gap-24 sm:grid-cols-2">
        <MetricTile
          heading={words.activeMembers.heading}
          figure={words.activeMembers.figure(data.activeMembers.active, data.activeMembers.total)}
          how={words.activeMembers.how}
          tone="accent"
        />
        <MetricTile
          heading={words.onboarding.heading}
          figure={onboardingFigure}
          detail={
            data.onboarding.enabledSteps > 0 && data.onboarding.totalMembers > 0
              ? words.onboarding.detail(
                  data.onboarding.completedMembers,
                  data.onboarding.totalMembers,
                )
              : undefined
          }
          how={words.onboarding.how(data.onboarding.enabledSteps)}
        />
        <MetricTile
          heading={words.timeToClaim.heading}
          figure={claimFigure}
          how={words.timeToClaim.how(data.timeToClaim.sampleSize)}
        />
        <MetricTile
          heading={words.timeInReview.heading}
          figure={reviewFigure}
          how={words.timeInReview.how(data.timeInReview.sampleSize)}
        />
      </Card>

      <section aria-labelledby={tasksHeadingId}>
        <Card className="grid grid-cols-1 gap-16">
          <div className="grid grid-cols-1 gap-8">
            <h2 id={tasksHeadingId} className="w-fit max-w-full text-title-sm">
              {words.tasksPerWeek.heading}
            </h2>
            <p className="w-fit max-w-form text-body-sm text-ink-soft">
              {words.tasksPerWeek.how(data.timeZone, data.weekStart)}
            </p>
          </div>
          <ul
            aria-label={words.tasksPerWeek.heading}
            className="grid grid-cols-1 divide-y divide-line"
          >
            {data.tasksPerWeek.map((week, index) => (
              <li
                key={week.weekStart}
                className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4 py-12 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center gap-8">
                  <span className="text-body">
                    {dayWithoutYear(week.weekStart)} – {dayWithoutYear(week.weekEnd)}
                  </span>
                  {index === 0 && <Tag>{words.tasksPerWeek.thisWeek}</Tag>}
                </div>
                <span className="text-body-sm text-ink-soft">
                  {words.tasksPerWeek.counts(week.opened, week.done)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section aria-labelledby={eventsHeadingId}>
        <Card className="grid grid-cols-1 gap-16">
          <div className="grid grid-cols-1 gap-8">
            <h2 id={eventsHeadingId} className="w-fit max-w-full text-title-sm">
              {words.events.heading}
            </h2>
            <p className="w-fit max-w-full text-display text-ink">{eventsFigure}</p>
            {data.events.totalEvents > 0 && (
              <p className="w-fit max-w-form text-body-sm text-ink">
                {words.events.detail(
                  data.events.totalAttended,
                  data.events.totalSignups,
                  data.events.totalEvents,
                )}
              </p>
            )}
            <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.events.how}</p>
          </div>
          {data.events.recent.length === 0 ? (
            <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.events.empty}</p>
          ) : (
            <ul
              aria-label={words.events.recentList}
              className="grid grid-cols-1 divide-y divide-line"
            >
              {data.events.recent.map((event) => (
                <li key={event.id} className="grid grid-cols-1 gap-4 py-12 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-8">
                    <span className="text-body wrap-anywhere">{event.title}</span>
                    <Tag>{words.events.source[event.source]}</Tag>
                  </div>
                  <p className="w-fit max-w-form text-body-sm text-ink-soft">
                    {dayOfDate(event.date, data.timeZone)} ·{' '}
                    {words.events.rowCounts(event.signups, event.attended)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </div>
  );
}
