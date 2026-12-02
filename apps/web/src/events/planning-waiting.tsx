import { text } from '../text';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';

const words = text.planning;
const facts = [
  text.proposals.goal,
  text.proposals.audience,
  text.proposals.roughDate,
  text.proposals.needs,
  text.proposals.amount,
];

/** Keep the footer below the form during a private membership check without showing its contents. */
export function PlanningWaiting({
  review,
  detail,
  canCreate,
}: {
  review: boolean;
  detail: boolean;
  canCreate: boolean;
}) {
  return (
    <>
      <span role="status" className="sr-only">
        {text.load.waiting}
      </span>
      <div aria-hidden className="grid gap-24">
        {detail && waitingLine(review ? text.proposals.detail : words.draftTitle)}
        {detail && review ? (
          <>
            <div>
              {waitingLine(text.proposals.status)}
              {waitingLine(text.proposals.statuses.proposed, 'mt-4 py-4 text-body-sm')}
            </div>
            <div className="grid gap-8">
              {waitingLine(text.proposals.comments, 'text-title-sm')}
              {waitingLine(text.proposals.noComments)}
            </div>
            <div className="grid gap-16 border-t border-line pt-16">
              {facts.map((label) => (
                <div key={label}>
                  {waitingLine(label)}
                  {waitingLine(text.proposals.detail, 'leading-reading')}
                </div>
              ))}
            </div>
            <div className="grid gap-16 border-t border-line pt-16">
              {waitingLine(words.needsSecond)}
              <div className="grid gap-8">
                {waitingLine(words.message)}
                {waitingBlock('min-h-96 rounded-field')}
              </div>
              <div className="flex flex-wrap gap-12">
                {[words.approve, words.ask, words.decline].map((label) => (
                  <div key={label}>{waitingButton(label)}</div>
                ))}
              </div>
            </div>
          </>
        ) : detail ? (
          <>
            {waitingLine(words.private)}
            <div className="grid gap-16">
              {[
                text.proposals.title,
                words.description,
                words.location,
                text.proposals.audience,
                words.starts('UTC'),
                words.ends('UTC'),
                words.capacity,
              ].map((label) => (
                <div key={label} className="grid gap-8">
                  {waitingLine(label)}
                  {waitingBlock(
                    label === words.description
                      ? 'min-h-96 rounded-field'
                      : 'h-control rounded-field',
                  )}
                </div>
              ))}
              <div className="flex gap-12">
                {waitingButton(words.save)}
                {waitingButton(words.publish)}
              </div>
            </div>
          </>
        ) : (
          <>
            {waitingLine(
              review ? text.proposals.detail : words.draftTitle,
              'min-h-control-dense py-8 text-title-sm',
            )}
            {!review && canCreate && (
              <div className="grid gap-12">
                {waitingLine(words.draftTitle)}
                {waitingBlock('h-control rounded-field')}
                {waitingButton(words.create)}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
