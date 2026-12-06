import { can, teamLimits } from '@nucleate/shared';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { waitingBlock, waitingLine } from '../ui/skeleton';

const words = text.teams;
const field = waitingBlock('h-control rounded-field');
const action = waitingBlock('h-control w-96 rounded-control');

function fieldWaiting(label: string, hint: string) {
  return (
    <div className="grid gap-8">
      {waitingLine(label)}
      {field}
      {waitingLine(hint, 'text-body-sm max-sm:min-h-two-lines')}
    </div>
  );
}

/** Match each route's first cards while its module and its authorized roster arrive. */
export function TeamsWaiting({ detail = false }: { detail?: boolean }) {
  const { member, chapter } = useMe();
  const lead = can(member, 'manage-teams');
  return (
    <>
      <p className="sr-only" role="status">
        {text.load.waiting}
      </p>
      <Card aria-hidden aria-busy className="grid gap-24">
        <div className="grid gap-8">
          {waitingLine(words.title, 'text-title sm:text-title-lg')}
          {waitingLine(
            detail ? words.purposeHint : words.whatFor(chapter.name),
            detail ? 'text-body' : 'text-body-sm',
          )}
        </div>
        {detail ? (
          <div className="grid gap-16">
            {waitingLine(words.onIt)}
            {action}
          </div>
        ) : (
          lead && (
            <div className="grid gap-16">
              {fieldWaiting(words.name, words.nameHint(teamLimits.name))}
              {fieldWaiting(words.purpose, words.purposeHint)}
              {waitingBlock('h-control rounded-control')}
            </div>
          )
        )}
      </Card>
      <Card aria-hidden className="grid gap-16">
        {detail && waitingLine(words.members, 'text-title-sm')}
        {detail &&
          lead &&
          [words.toAdd, words.teamCoordinator].map((label) => (
            <div key={label} className="grid gap-8">
              {waitingLine(label)}
              {field}
              {waitingBlock('h-control-dense w-96 rounded-control')}
            </div>
          ))}
        {[0, 1].map((row) => (
          <div key={row} className="grid gap-4 py-8">
            {waitingLine(words.title, detail ? 'text-body' : 'text-title-sm')}
            {waitingLine(detail ? words.teamCoordinator : words.purposeHint)}
            {!detail && waitingLine(words.noCoordinator)}
          </div>
        ))}
      </Card>
    </>
  );
}
