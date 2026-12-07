import { focusWords, text } from '../text';
import { Card } from '../ui/card';
import { waitingBlock, waitingLine } from '../ui/skeleton';

const words = focusWords;

/**
 * The Focus place while the member's focus is asked for: the form's own shape, in grey. The form
 * offers the member's tasks only when they hold one, so the skeleton keeps that choice's room when
 * `tasks` says they do.
 */
export function FocusWaiting({ tasks }: { tasks: boolean }) {
  return (
    <Card aria-busy>
      <div aria-hidden className="grid grid-cols-1 gap-24">
        {waitingLine(text.places.focus.name, 'text-title sm:text-title-lg')}
        <div className="grid gap-8">
          {waitingLine(words.working)}
          {waitingBlock('h-control rounded-field')}
          {/* Who sees the words is not known before the answer: either sentence has this room. */}
          {waitingLine(words.seen(true), 'text-body-sm max-sm:min-h-two-lines')}
        </div>
        {tasks && (
          <div className="grid gap-8">
            {waitingLine(words.myTasks)}
            {waitingBlock('h-control-dense rounded-field')}
          </div>
        )}
        <div className="grid gap-8">
          {waitingLine(words.length)}
          <div className="grid grid-cols-2 gap-8">
            {Object.keys(words.lengths).map((length) => (
              <div key={length}>{waitingBlock('h-control-dense rounded-control')}</div>
            ))}
          </div>
        </div>
        <div>{waitingBlock('h-control w-1/2 rounded-control')}</div>
      </div>
      <span className="sr-only">{text.load.waiting}</span>
    </Card>
  );
}

/** The session screen while the session is asked for: the card's own shape, in grey. */
export function SessionWaiting() {
  return (
    <Card aria-busy>
      <div aria-hidden className="grid grid-cols-1 justify-items-center gap-24 text-center">
        {waitingLine(words.states.running)}
        {waitingBlock('aspect-square w-1/2 rounded-control')}
        <div className="grid w-full gap-8">
          {waitingLine(words.working, 'text-title sm:text-title-lg')}
          {waitingLine('00:00', 'text-display')}
        </div>
        <div className="grid w-full grid-cols-2 gap-12">
          {waitingBlock('h-control rounded-control')}
          {waitingBlock('h-control rounded-control')}
        </div>
      </div>
      <span className="sr-only">{text.load.waiting}</span>
    </Card>
  );
}
