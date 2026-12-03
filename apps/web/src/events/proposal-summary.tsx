import { dayOf, dayOfDate, displayBudget, type Proposal } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useMe } from '../shell/chapter';
import { titleLink } from '../ui/title-link';
import { text } from '../text';
const words = text.proposals;
export function ProposalSummary({ proposal, zone }: { proposal: Proposal; zone: string }) {
  const { chapter } = useMe();
  return (
    <>
      <div>
        <p className="text-body-sm text-ink-soft">{words.status}</p>
        <p className="mt-4 w-fit rounded-field bg-yellow-tint px-12 py-4 text-body-sm">
          {words.statuses[proposal.status]}
        </p>
      </div>
      {proposal.eventId && (
        <Link
          className={titleLink}
          to="/$chapter/events/drafts/{-$id}"
          params={{ chapter: chapter.slug, id: proposal.eventId }}
          state={{ pressed: 'ifUnclaimed' }}
        >
          {text.planning.openDraft}
        </Link>
      )}
      <section className="grid gap-8">
        <h2 className="text-title-sm">{words.comments}</h2>
        {proposal.comments.length ? (
          <ul aria-label={words.comments} className="grid gap-12">
            {proposal.comments.map((c) => (
              <li key={c.id} className="grid justify-items-start gap-4">
                <div className="flex min-w-0 max-w-full flex-wrap gap-x-8 text-body-sm">
                  <span className="wrap-anywhere">{c.author}</span>
                  <time dateTime={c.at} className="text-ink-soft">
                    {dayOf(new Date(c.at), zone)}
                  </time>
                </div>
                <p className="w-fit leading-reading whitespace-pre-wrap wrap-anywhere">{c.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-ink-soft">{words.noComments}</p>
        )}
      </section>
      <dl className="grid gap-16 border-t border-line pt-16">
        {(
          [
            [words.goal, proposal.goal],
            [words.audience, proposal.audience],
            [
              words.roughDate,
              <time dateTime={proposal.roughDate}>{dayOfDate(proposal.roughDate, zone)}</time>,
            ],
            [words.needs, proposal.needs],
            [words.amount, displayBudget(proposal.budgetMinor, proposal.currency)],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-body-sm text-ink-soft">{label}</dt>
            <dd className="w-fit leading-reading whitespace-pre-wrap wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
