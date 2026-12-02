import {
  dayOf,
  dayOfDate,
  displayBudget,
  proposalListSchema,
  proposalSchema,
  timeZoneOrDevice,
  type Proposal,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { sessionChanges } from '../session-change';
import { ask, useAnswer } from '../api';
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
const title = 'w-fit text-title wrap-anywhere sm:text-title-lg';
const layout = 'grid min-w-0 grid-cols-1 gap-24';
const pressed = { pressed: 'ifUnclaimed' } as const;

function ProposalLink({ chapter, to }: { chapter: string; to: 'events' | 'list' | 'form' }) {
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
  const result = useAnswer(async () =>
    proposalSchema.parse(
      await (await ask(`/api/c/${chapter.slug}/proposals/${encodeURIComponent(id)}`)).json(),
    ),
  );
  if (result.state === 'loading') return <ProposalWaiting mode="detail" />;
  const changed = result.state === 'ready' && result.data.memberId !== member.id;
  const missing = result.state === 'refused' && result.refusal === 'not-found';
  return (
    <Card className={layout}>
      <h1 {...heading} className={title}>
        {result.state === 'ready' && !changed
          ? result.data.title
          : missing
            ? words.missing
            : words.detail}
      </h1>
      {changed ? (
        <ProposalMemberChanged />
      ) : result.state === 'ready' ? (
        <Summary proposal={result.data} zone={timeZoneOrDevice(member.timeZone)} />
      ) : result.refusal === 'signed-out' ? (
        <ProposalSignIn item={id} />
      ) : (
        !missing && <NotLoaded says={words.readFailed} retry={result.retry} />
      )}
      <ProposalLink chapter={chapter.slug} to="list" />
    </Card>
  );
}

function Proposals({ mode }: { mode: 'form' | 'list' }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const result = useAnswer(async () =>
    proposalListSchema.parse(await (await ask(`/api/c/${chapter.slug}/proposals`)).json()),
  );
  if (result.state === 'loading') return <ProposalWaiting mode={mode} />;
  return (
    <Card className={layout}>
      <h1 {...heading} className={title}>
        {mode === 'form' ? words.new : words.mine}
      </h1>
      {result.state === 'refused' && result.refusal === 'signed-out' ? (
        <ProposalSignIn item={mode === 'form' ? 'new' : ''} />
      ) : result.state === 'refused' ? (
        <NotLoaded
          says={mode === 'form' ? words.currencyFailed : words.listFailed}
          retry={result.retry}
        />
      ) : result.data.memberId !== member.id ? (
        <ProposalMemberChanged />
      ) : mode === 'form' ? (
        <ProposalForm
          key={chapter.slug + ':' + result.data.memberId}
          memberId={result.data.memberId}
          currency={result.data.currency}
          refresh={result.refresh}
        />
      ) : result.data.proposals.length ? (
        <ul aria-label={words.mine} className="divide-y divide-line">
          {result.data.proposals.map((p) => (
            <li key={p.id} className="grid justify-items-start gap-8 py-8">
              <Link
                className={titleLink}
                state={pressed}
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
      <div className="flex flex-wrap gap-x-24">
        {mode === 'list' && <ProposalLink chapter={chapter.slug} to="form" />}
        <ProposalLink chapter={chapter.slug} to={mode === 'form' ? 'list' : 'events'} />
      </div>
    </Card>
  );
}

export default function ProposalPage(
  props: { mode: 'form' | 'list' } | { mode: 'detail'; id: string },
) {
  const [visit, setVisit] = useState({ visible: !document.hidden, generation: 0 });
  useLayoutEffect(() => {
    // Drop the private view and any in-flight read before this tab can show it again.
    const recheck = () => {
      flushSync(() => {
        setVisit((v) => ({ visible: !document.hidden, generation: v.generation + 1 }));
      });
    };
    const changes =
      typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(sessionChanges);
    changes?.addEventListener('message', recheck);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      changes?.close();
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, []);
  if (!visit.visible) return <ProposalWaiting mode={props.mode} />;
  return props.mode === 'detail' ? (
    <Detail key={visit.generation} id={props.id} />
  ) : (
    <Proposals key={visit.generation} mode={props.mode} />
  );
}
