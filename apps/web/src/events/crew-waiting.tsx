import { text } from '../text';
import { Card } from '../ui/card';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';

/** Neutral section geometry for a first read. An established visit retains its measured card height. */
export function CrewWaiting() {
  return (
    <div aria-busy>
      <div aria-hidden className="grid grid-cols-1 gap-24">
        {waitingLine(text.events.all, 'flex min-h-control-dense items-center text-title-sm')}
        <div className="grid justify-items-start gap-8 border-t border-line pt-16">
          {waitingLine(text.load.waiting, 'text-title-sm')}
          {waitingLine(text.load.waiting, 'text-body-sm')}
        </div>
        {[text.crew.roles, text.crew.tasks].map((label) => (
          <div key={label} className="grid justify-items-start gap-12 border-t border-line pt-16">
            {waitingLine(label, 'text-title-sm')}
            {waitingLine(text.load.waiting)}
            {waitingBlock('h-control w-full rounded-field')}
            {waitingButton(text.load.waiting)}
          </div>
        ))}
        <div className="grid grid-cols-1 gap-16 border-t border-line pt-16">
          {waitingLine(text.load.waiting, 'text-title-sm')}
          <div className="grid gap-4 rounded-field bg-canvas p-16">
            {[text.crew.spent, text.crew.planned, text.crew.budget, text.load.waiting].map(
              (word) => (
                <div key={word}>{waitingLine(word)}</div>
              ),
            )}
          </div>
          {waitingLine(text.load.waiting)}
          <div className="grid grid-cols-1 gap-12">
            <BlankField label={text.crew.item} />
            <div className="grid grid-cols-1 gap-12 sm:grid-cols-2">
              <BlankField label={text.crew.planned} />
              <BlankField label={text.crew.spent} />
            </div>
            {waitingButton(text.load.waiting)}
          </div>
        </div>
      </div>
      <p role="status" className="sr-only">
        {text.load.waiting}
      </p>
    </div>
  );
}

export function CrewOpening() {
  return (
    <Card className="grid grid-cols-1 gap-24">
      <h1 className="text-title sm:text-title-lg">{text.events.crew}</h1>
      <CrewWaiting />
    </Card>
  );
}

function BlankField({ label }: { label: string }) {
  return (
    <div className="grid gap-8">
      {waitingLine(label)}
      {waitingBlock('h-control w-full rounded-field')}
    </div>
  );
}
