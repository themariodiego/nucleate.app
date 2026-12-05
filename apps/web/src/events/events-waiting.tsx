import { text } from '../text';
import { waitingButton, waitingLine } from '../ui/skeleton';

const words = text.events;

/** Reserve the space of two upcoming dates and one past date on the first read. */
export function EventsWaiting() {
  return (
    <div aria-busy>
      <div aria-hidden className="grid gap-24">
        {[words.upcoming, words.past].map((section, index) => (
          <div key={section} className="grid gap-8">
            {waitingLine(section, 'text-title-sm')}
            <div className="divide-y divide-line">
              {(index === 0 ? [words.upcoming, words.calendar] : [words.past]).map((label) => (
                <div key={label} className="grid justify-items-start py-8">
                  {waitingLine(words.upcoming)}
                  {waitingLine(label, 'flex min-h-control-dense items-center py-8 text-title-sm')}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{text.load.waiting}</span>
    </div>
  );
}

export function EventMetadataWaiting() {
  return (
    <div className="grid gap-16">
      <div>
        {waitingLine(words.when)}
        {waitingLine(words.upcoming, 'text-body')}
        {waitingLine(words.where)}
      </div>
      {[words.where, words.audience].map((label) => (
        <div key={label}>
          {waitingLine(label)}
          {waitingLine(words.details, 'text-body')}
        </div>
      ))}
      {waitingLine(words.availability, 'py-4 text-body-sm')}
    </div>
  );
}

/** The detail card has its own title, description, four facts and three actions. */
export function EventWaiting() {
  return (
    <div aria-busy>
      <div aria-hidden className="grid justify-items-start gap-24">
        <div className="grid gap-8">
          {waitingLine(words.upcoming, 'text-title sm:text-title-lg')}
          {waitingLine(words.failed, 'leading-reading')}
        </div>
        <EventMetadataWaiting />
        <div className="grid justify-items-start gap-8">
          {waitingLine(words.notSignedUp)}
          <p className="invisible text-body-sm">{words.checked}</p>
          <div>{waitingButton(words.join)}</div>
        </div>
        {waitingLine(words.crew, 'flex min-h-control-dense items-center text-title-sm')}
        <div>{waitingButton(words.calendar)}</div>
        {waitingLine(words.all, 'flex min-h-control-dense items-center text-title-sm')}
      </div>
      <span className="sr-only">{text.load.waiting}</span>
    </div>
  );
}
