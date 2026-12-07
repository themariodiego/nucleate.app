import { dayOfDate, weekdayOf } from '@nucleate/shared';
import type { WeekDay } from '@nucleate/shared/focus';
import { useId } from 'react';
import { focusWords } from '../text';

const words = focusWords.week;
const cell = 'py-8 pl-8 text-right';
const head = 'py-8 text-left';

/** A figure of a day: nought is drawn softer, so that the days something happened on stand out. */
const figure = (said: string, nought: boolean) => (
  <td className={`${cell} ${nought ? 'text-ink-soft' : ''}`}>{said}</td>
);

/** What a week comes to: each column added up. */
export const totalOf = (days: WeekDay[]) =>
  days.reduce(
    (sum, day) => ({
      focusMinutes: sum.focusMinutes + day.focusMinutes,
      tasksDone: sum.tasksDone + day.tasksDone,
      xp: sum.xp + day.xp,
    }),
    { focusMinutes: 0, tasksDone: 0, xp: 0 },
  );

function Figures({ of }: { of: Omit<WeekDay, 'date'> }) {
  return (
    <>
      {figure(words.time(of.focusMinutes), of.focusMinutes === 0)}
      {figure(String(of.tasksDone), of.tasksDone === 0)}
      {figure(String(of.xp), of.xp === 0)}
    </>
  );
}

/**
 * One week, day by day: a row for each day from the week's first, with its focus time, the tasks
 * done on it and its XP, and their total. A day that has not come yet has its row and no figures.
 * A row is named by its weekday alone, which the narrowest phone has room for; the dates of the
 * week stand over the table.
 */
export function WeekDays({ name, days, today }: { name: string; days: WeekDay[]; today: string }) {
  const title = useId();
  const [first, last] = [days.at(0)?.date ?? today, days.at(-1)?.date ?? today];
  // A date is told as its chapter's calendar keeps it, with its year when that is not today's.
  const said = (date: string) => dayOfDate(date, 'UTC', new Date(`${today}T12:00:00Z`));
  return (
    <div className="grid grid-cols-1 content-start gap-4">
      <h3 id={title} className="text-body">
        {name}
      </h3>
      <p className="text-body-sm text-ink-soft">{words.range(said(first), said(last))}</p>
      {/* Columns of set widths: the two weeks line up, figure under figure, whatever they hold. */}
      <table aria-labelledby={title} className="w-full table-fixed text-body-sm tabular-nums">
        <thead>
          <tr className="align-bottom text-ink-soft">
            <th scope="col" className={`${head} w-1/6`}>
              {words.columns.day}
            </th>
            <th scope="col" className={`${cell} w-2/5`}>
              {words.columns.focus}
            </th>
            <th scope="col" className={cell}>
              {words.columns.tasks}
            </th>
            <th scope="col" className={`${cell} w-1/6`}>
              {words.columns.xp}
            </th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date} className="border-t border-line">
              <th scope="row" className={head}>
                {weekdayOf(day.date)}
              </th>
              {day.date > today ? <td colSpan={3} /> : <Figures of={day} />}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line-strong">
            <th scope="row" className={head}>
              {words.total}
            </th>
            <Figures of={totalOf(days)} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
