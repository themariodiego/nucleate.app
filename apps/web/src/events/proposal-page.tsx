import {
  dayOf,
  dayOfDate,
  displayBudget,
  proposalSchema,
  timeZoneOrDevice,
  type Proposal,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { keyboardIsOnPage } from '../ui/keyboard';
import { onProposalReceipt } from './use-proposal-draft';
import { ask, refusalOf } from '../api';
import { useTabMember } from '../use-tab-member';
import { ProposalIndex, ProposalLink, useProposalList, layout, title } from './proposal-index';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { NotLoaded } from '../ui/not-loaded';
import { titleLink } from '../ui/title-link';
import { ProposalForm } from './proposal-form';
import { ProposalMemberChanged, ProposalSignIn } from './proposal-sign-in';
import { ProposalWaiting } from './proposal-waiting';

const words = text.proposals;
function Summary({ proposal, zone }: { proposal: Proposal; zone: string }) {
  return (
    <>
      <div>
        <p className="text-body-sm text-ink-soft">{words.status}</p>
        <p className="mt-4 w-fit rounded-field bg-yellow-tint px-12 py-4 text-body-sm">
          {words.statuses[proposal.status]}
        </p>
      </div>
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

function Detail({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const read = useCallback(
    async (slug: string) => {
      const data = proposalSchema.parse(
        await (await ask(`/api/c/${slug}/proposals/${encodeURIComponent(id)}`)).json(),
      );
      return { memberId: data.memberId, data };
    },
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  if (state.kind === 'checking') return <ProposalWaiting mode="detail" />;
  const proposal = state.kind === 'ready' ? state.data : undefined;
  const refusal = state.kind === 'refused' && refusalOf(state.error);
  const missing = refusal === 'not-found';
  return (
    <Card className={layout}>
      <h1 {...heading} className={title}>
        {proposal?.title ?? (missing ? words.missing : words.detail)}
      </h1>
      {proposal ? (
        <Summary proposal={proposal} zone={timeZoneOrDevice(member.timeZone)} />
      ) : state.kind === 'changed' ? (
        <ProposalMemberChanged />
      ) : refusal === 'signed-out' ? (
        <ProposalSignIn item={id} />
      ) : (
        !missing && <NotLoaded says={words.readFailed} retry={guard.check} />
      )}
      <ProposalLink chapter={chapter.slug} to="list" />
    </Card>
  );
}

function ProposalList() {
  const { chapter, member } = useMe();
  const linkToResume = useRef<string | undefined>(undefined);
  const visit = useProposalList(() => {
    const active = document.activeElement;
    if (active instanceof HTMLAnchorElement && active.closest('main'))
      linkToResume.current = active.href;
  });
  const { guard, state } = visit;
  useLayoutEffect(
    () =>
      onProposalReceipt(chapter.slug, member.id, () => {
        // The active list's last read may have preceded commit. The chapter decides which rows return.
        const kind = guard.snapshot().kind;
        if (kind === 'ready' || kind === 'checking') guard.check();
      }),
    [chapter.slug, member.id, guard],
  );
  useLayoutEffect(() => {
    if (state.kind === 'checking') return;
    const href = linkToResume.current;
    linkToResume.current = undefined;
    if (!href || state.kind !== 'ready') return;
    if (!keyboardIsOnPage() && document.activeElement !== document.querySelector('main h1')) return;
    const links = document.querySelectorAll<HTMLAnchorElement>('main a[href]');
    // The short loading card can reset the page scroll. Let focus reveal the restored link.
    [...links].find((link) => link.href === href)?.focus();
  }, [state]);
  const proposals = visit.state.kind === 'ready' ? visit.state.data.proposals : [];
  return (
    <ProposalIndex mode="list" visit={visit}>
      {proposals.length ? (
        <ul aria-label={words.mine} className="divide-y divide-line">
          {proposals.map((p) => (
            <li key={p.id} className="grid justify-items-start gap-8 py-8">
              <Link
                className={titleLink}
                state={{ pressed: 'ifUnclaimed' }}
                to="/$chapter/events/proposals/$id"
                params={{ chapter: chapter.slug, id: p.id }}
              >
                {p.title}
              </Link>
              <span className="text-body-sm text-ink-soft">{words.statuses[p.status]}</span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>{words.empty}</EmptyState>
      )}
    </ProposalIndex>
  );
}

export default function ProposalPage(
  props: { mode: 'form' | 'list' } | { mode: 'detail'; id: string },
) {
  const { chapter, member } = useMe();
  const owner = JSON.stringify([chapter.slug, member.id]);
  if (props.mode === 'detail') return <Detail key={owner + props.id} id={props.id} />;
  if (props.mode === 'form') return <ProposalForm key={owner} />;
  return <ProposalList key={owner} />;
}
