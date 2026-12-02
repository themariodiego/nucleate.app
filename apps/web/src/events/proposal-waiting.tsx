import { text } from '../text';
import { Card } from '../ui/card';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';

const words = text.proposals;
export type ProposalMode = 'detail' | 'form' | 'list';

const link = 'flex min-h-control-dense w-fit items-center py-8 text-title-sm';
const facts = [words.goal, words.audience, words.roughDate, words.needs, words.amount];

export function ProposalWaiting({ mode }: { mode: ProposalMode }) {
  const title = mode === 'list' ? words.mine : mode === 'form' ? words.new : words.detail;
  return (
    <Card aria-busy>
      <div aria-hidden className="grid grid-cols-1 gap-24">
        {waitingLine(title, 'text-title sm:text-title-lg')}
        {mode === 'list' ? (
          <div className="grid justify-items-start gap-8 py-8">
            {waitingLine(words.detail, link)}
            {waitingLine(words.statuses.proposed)}
          </div>
        ) : mode === 'form' ? (
          <div className="grid grid-cols-1 gap-16">
            {[words.title, ...facts].map((label) => (
              <div key={label} className="grid gap-8">
                {waitingLine(label)}
                {waitingBlock('h-control rounded-field')}
              </div>
            ))}
            <div>{waitingButton(words.submit)}</div>
          </div>
        ) : (
          <>
            <div>
              {waitingLine(words.status)}
              {waitingLine(words.statuses.proposed, 'mt-4 py-4 text-body-sm')}
            </div>
            <div className="grid gap-8">
              {waitingLine(words.comments, 'text-title-sm')}
              <div className="grid gap-4">
                {waitingLine(words.status)}
                {waitingLine(words.noComments, 'leading-reading')}
              </div>
            </div>
            <div className="grid gap-16 border-t border-line pt-16">
              {facts.map((label) => (
                <div key={label}>
                  {waitingLine(label)}
                  {waitingLine(words.detail, 'leading-reading')}
                </div>
              ))}
            </div>
          </>
        )}
        <div className="flex flex-wrap gap-x-24">
          {mode === 'list' && waitingLine(words.new, link)}
          {waitingLine(mode === 'list' ? text.events.all : words.mine, link)}
        </div>
      </div>
      <span className="sr-only">{text.load.waiting}</span>
    </Card>
  );
}
