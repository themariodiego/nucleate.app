import { text } from '../text';
import { Card } from '../ui/card';
import { Bar } from '../ui/skeleton';

/** Keep the heading and the beginning of the roster in place during module and data loading. */
export function TeamsWaiting() {
  const words = text.teams;
  return (
    <>
      <Card aria-busy className="grid gap-8">
        <div aria-hidden className="text-title sm:text-title-lg">
          <Bar>{words.title}</Bar>
        </div>
        <p aria-hidden>
          <Bar>{words.purposeHint}</Bar>
        </p>
        <p className="sr-only" role="status">
          {text.load.waiting}
        </p>
      </Card>
      <Card aria-hidden className="grid gap-24">
        <p className="text-title-sm">
          <Bar>{words.members}</Bar>
        </p>
        {[0, 1].map((row) => (
          <div key={row} className="grid gap-8">
            <Bar>{words.title}</Bar>
            <Bar>{words.purposeHint}</Bar>
          </div>
        ))}
      </Card>
    </>
  );
}
