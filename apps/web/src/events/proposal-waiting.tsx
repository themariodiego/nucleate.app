import { text } from '../text';
import { Card } from '../ui/card';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';

const words = text.proposals;
export type ProposalMode = 'detail' | 'form' | 'list';

export function ProposalWaiting({ mode }: { mode: ProposalMode }) {
  const title = mode === 'list' ? words.mine : mode === 'form' ? words.new : words.detail;
  return (
    <Card aria-busy>
      <div aria-hidden className="grid gap-24">
        {waitingLine(title, 'text-title sm:text-title-lg')}
        {mode === 'list' ? (
          <div>
            {waitingLine(words.detail, 'text-title-sm py-8')}
            {waitingLine(words.statuses.proposed)}
          </div>
        ) : (
          <div className="grid gap-16">
            {(mode === 'form'
              ? [
                  words.title,
                  words.goal,
                  words.audience,
                  words.roughDate,
                  words.needs,
                  words.amount,
                ]
              : [
                  words.status,
                  words.comments,
                  words.goal,
                  words.audience,
                  words.roughDate,
                  words.needs,
                  words.amount,
                ]
            ).map((label) => (
              <div key={label} className={mode === 'form' ? 'grid gap-8' : ''}>
                {waitingLine(label)}
                {mode === 'form'
                  ? waitingBlock('h-control rounded-field')
                  : waitingLine(words.detail, 'text-body')}
              </div>
            ))}
          </div>
        )}
        {mode === 'form'
          ? waitingButton(words.submit)
          : waitingLine(words.mine, 'py-8 text-title-sm')}
      </div>
      <span className="sr-only">{text.load.waiting}</span>
    </Card>
  );
}
