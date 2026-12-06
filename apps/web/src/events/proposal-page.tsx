import { liveEvents, proposalSchema, timeZoneOrDevice } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { useChapterRecovery } from '../shell/chapter-route';
import { MemberChanged } from '../ui/member-changed';
import { keyboardIsOnPage } from '../ui/keyboard';
import { onProposalReceipt } from './use-proposal-draft';
import { ProposalSummary } from './proposal-summary';
import { ask, refusalOf, useLive } from '../api';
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
/** Recheck the verified member after every subscription gap, including the first HTTP snapshot. */
function useProposalDecisions(chapter: string, check: () => void) {
  useLive(
    chapter,
    {
      onFirstOpen: check,
      onReopen: check,
      onEvent: (event) => {
        if (event === liveEvents.proposals) check();
      },
    },
    true,
  );
}

function Detail({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const read = useCallback(
    async (slug: string, expectedMember: string) => {
      const data = proposalSchema.parse(
        await (
          await ask(`/api/c/${slug}/proposals/${encodeURIComponent(id)}`, 'GET', undefined, {
            'X-Expected-Member': expectedMember,
          })
        ).json(),
      );
      return { memberId: data.memberId, data };
    },
    [id],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, read);
  useProposalDecisions(chapter.slug, guard.check);
  const recovery = useChapterRecovery(true, true);
  if (state.kind === 'checking') return <ProposalWaiting mode="detail" />;
  const proposal = state.kind === 'ready' ? state.data : undefined;
  const refusal = state.kind === 'refused' && refusalOf(state.error);
  const unavailable = refusal === 'not-found' || state.kind === 'changed';
  const label = (
    <h1 {...heading} className={title}>
      {proposal?.title ?? (unavailable ? words.missing : words.detail)}
    </h1>
  );
  return (
    <Card className={layout}>
      {unavailable
        ? recovery(
            <>
              {label}
              {state.kind === 'changed' && <ProposalMemberChanged />}
            </>,
            <>
              {label}
              <MemberChanged />
            </>,
          )
        : label}
      {proposal ? (
        <ProposalSummary proposal={proposal} zone={timeZoneOrDevice(member.timeZone)} />
      ) : refusal === 'signed-out' ? (
        <ProposalSignIn item={id} />
      ) : (
        !unavailable && <NotLoaded says={words.readFailed} retry={guard.check} />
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
  useProposalDecisions(chapter.slug, guard.check);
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
