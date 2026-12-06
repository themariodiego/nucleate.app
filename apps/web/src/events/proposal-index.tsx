import { proposalListSchema } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ask, refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { titleLink } from '../ui/title-link';
import { useTabMember } from '../use-tab-member';
import { ProposalMemberChanged, ProposalSignIn } from './proposal-sign-in';
import { ProposalWaiting } from './proposal-waiting';

const words = text.proposals;
export const title = 'w-fit text-title wrap-anywhere sm:text-title-lg';
export const layout = 'grid min-w-0 grid-cols-1 gap-24';
const pressed = { pressed: 'ifUnclaimed' } as const;

export function ProposalLink({ chapter, to }: { chapter: string; to: 'events' | 'list' | 'form' }) {
  if (to === 'events')
    return (
      <Link
        to="/$chapter/$place"
        params={{ chapter, place: 'events' }}
        state={pressed}
        className={titleLink}
      >
        {text.events.all}
      </Link>
    );
  if (to === 'list')
    return (
      <Link
        data-proposal-list
        to="/$chapter/events/proposals"
        params={{ chapter }}
        state={pressed}
        className={titleLink}
      >
        {words.mine}
      </Link>
    );
  return (
    <Link
      to="/$chapter/events/proposals/new"
      params={{ chapter }}
      state={pressed}
      className={titleLink}
    >
      {words.new}
    </Link>
  );
}

async function readProposals(chapter: string, member: string) {
  const data = proposalListSchema.parse(
    await (
      await ask(`/api/c/${chapter}/proposals`, 'GET', undefined, { 'X-Expected-Member': member })
    ).json(),
  );
  return { memberId: data.memberId, data };
}

export function useProposalList(beforeCover?: () => void) {
  const { chapter, member } = useMe();
  return useTabMember(chapter.slug, member.id, readProposals, beforeCover, true);
}

export function ProposalIndex({
  mode,
  visit,
  children,
}: {
  mode: 'form' | 'list';
  visit: ReturnType<typeof useProposalList>;
  children: ReactNode;
}) {
  const { chapter } = useMe();
  const heading = useTitleTakesKeyboard();
  const { state, guard } = visit;
  if (state.kind === 'checking') return <ProposalWaiting mode={mode} />;
  return (
    <Card className={layout}>
      <h1 {...heading} className={title}>
        {mode === 'form' ? words.new : words.mine}
      </h1>
      {state.kind === 'refused' ? (
        refusalOf(state.error) === 'signed-out' ? (
          <ProposalSignIn item={mode === 'form' ? 'new' : ''} />
        ) : (
          <NotLoaded
            says={mode === 'form' ? words.currencyFailed : words.listFailed}
            retry={guard.check}
          />
        )
      ) : state.kind === 'changed' ? (
        <ProposalMemberChanged />
      ) : (
        children
      )}
      <div className="flex flex-wrap gap-x-24">
        {mode === 'list' && <ProposalLink chapter={chapter.slug} to="form" />}
        <ProposalLink chapter={chapter.slug} to={mode === 'form' ? 'list' : 'events'} />
      </div>
    </Card>
  );
}
