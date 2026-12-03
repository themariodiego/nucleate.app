import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { memberChanged, refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { CrewWaiting } from './crew-waiting';
import { titleLink } from '../ui/title-link';
import { useCrewAccess } from './crew-access';
import { crewConflict, fetchCrew } from './crew-api';
import { BudgetPanel, RoleForm, useCrewDrafts, type Action, type Save } from './crew-forms';

import { EventProgress } from './event-wrap';

const w = text.crew;
function SignIn() {
  return (
    <a className={titleLink} href="/" target="_blank" rel="noopener">
      {w.signIn}
    </a>
  );
}

function AllEvents() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'events' }}
      state={{ pressed: 'ifUnclaimed' }}
      className={titleLink}
    >
      {text.events.all}
    </Link>
  );
}

export default function CrewScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const access = useCrewAccess(chapter.slug, id, member.id);
  const title = useTitleTakesKeyboard();
  const refusal = access.state.kind === 'refused' ? refusalOf(access.state.error) : undefined;
  return (
    <Card
      ref={access.card}
      className={`grid grid-cols-1 content-start gap-24 ${access.state.kind === 'checking' ? 'h-(--crew-height) overflow-hidden' : ''}`}
    >
      <h1 {...title} className="text-title sm:text-title-lg">
        {text.events.crew}
      </h1>
      {access.state.kind === 'checking' ? (
        <CrewWaiting />
      ) : access.state.kind === 'changed' ? (
        <IdentityChanged />
      ) : refusal === 'not-found' ? (
        <>
          <p>{text.events.missing}</p>
          <AllEvents />
        </>
      ) : refusal ? (
        <>
          {refusal === 'signed-out' && <SignIn />}
          <NotLoaded
            says={refusal === 'signed-out' ? w.signedOut : w.loadFailed}
            retry={access.guard.check}
          />
          <AllEvents />
        </>
      ) : null}
      {access.currency && (
        <Workspace key={member.id} currency={access.currency} access={access} id={id} />
      )}
    </Card>
  );
}

function IdentityChanged({ notice }: { notice?: Ref<HTMLParagraphElement> }) {
  return (
    <div className="grid justify-items-start gap-8">
      <p ref={notice} tabIndex={-1} role="alert">
        {w.identity}
      </p>
      <a className={titleLink} data-crew-focus="recovery" href={location.pathname}>
        {w.reopen}
      </a>
    </div>
  );
}
type Problem =
  | 'signedOut'
  | 'identity'
  | 'taken'
  | 'changed'
  | 'maximum'
  | 'denied'
  | 'failed'
  | 'missing'
  | 'closed'
  | 'published';
function Workspace({
  id,
  currency,
  access,
}: {
  id: string;
  currency: string;
  access: ReturnType<typeof useCrewAccess>;
}) {
  const { chapter, member } = useMe();
  const { crew, guard } = access;
  const [active, setActive] = useState<Action>();
  const busy = Boolean(active);
  const scope = JSON.stringify([chapter.slug, member.id, id]);
  const drafts = useCrewDrafts(scope, currency);
  const [problem, setProblem] = useState<Problem>();
  const refusedVisit = useRef<(() => boolean) | undefined>(undefined);
  const pending = useRef<
    | {
        change: Action;
        control: HTMLElement | null;
        success?: ((focus: boolean) => void) | undefined;
      }
    | undefined
  >(undefined);
  const notice = useRef<HTMLParagraphElement>(null);
  const held = useRef(false);
  const roles = useRef(new Map<string, HTMLElement>());
  const taskLink = useRef<HTMLAnchorElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // A verified read can settle a lost creation reply before the member presses Retry.
  useLayoutEffect(() => {
    const change = pending.current?.change;
    if (
      change?.kind !== 'line' ||
      change.before ||
      !crew?.budget?.lines.some((row) => row.id === change.id)
    )
      return;
    pending.current = undefined;
    setProblem(undefined);
  }, [crew, problem]);
  const submit: Save = async (change, control, success) => {
    if (held.current || (pending.current && pending.current.change !== change)) return;
    const ticket = guard.ticket();
    if (!ticket) return;
    const actionFocus = () => {
      const active = document.activeElement;
      return (
        active === control ||
        (active instanceof HTMLElement &&
          Boolean(control?.dataset.crewFocus) &&
          active.dataset.crewFocus === control?.dataset.crewFocus) ||
        notice.current?.parentElement?.contains(active) === true
      );
    };
    held.current = true;
    setActive(change);
    try {
      const updated = await fetchCrew(chapter.slug, id, { ...change, expectedMember: member.id });
      await ticket.resume((sameVisit) => {
        const focus = actionFocus();
        if (sameVisit && !ticket.update({ memberId: updated.memberId, data: updated })) return;
        pending.current = undefined;
        flushSync(() => {
          setProblem(undefined);
        });
        success?.(focus);
        if (focus && (change.kind === 'line' || change.kind === 'role'))
          root.current
            ?.querySelector<HTMLElement>(
              `[data-crew-focus="${change.kind === 'role' ? 'role' : 'item'}"]`,
            )
            ?.focus();
        if (focus && change.kind === 'claim') roles.current.get(change.id)?.focus();
        if (focus && change.kind === 'wrap')
          root.current?.querySelector<HTMLElement>('[data-crew-focus="publish-wrap"]')?.focus();
        if (focus && change.kind === 'checklist') taskLink.current?.focus();
      }, true);
    } catch (error) {
      const conflict = await crewConflict(error);
      const refusal = refusalOf(error);
      const reasons = {
        'signed-out': 'signedOut',
        'not-allowed': 'denied',
        'not-found': 'missing',
        failed: 'failed',
        unusable: 'failed',
      } as const;
      const why = memberChanged(error) ? 'identity' : (conflict ?? reasons[refusal]);
      const beforeRefresh = actionFocus();
      const currentConflict = Boolean(conflict && ticket.current());
      if (currentConflict) guard.check();
      await ticket.resume(
        () => {
          if (why === 'signedOut' || why === 'failed')
            pending.current = { change, control, success };
          else pending.current = undefined;
          const focus =
            actionFocus() || (beforeRefresh && document.activeElement === document.body);
          const visit = guard.ticket();
          refusedVisit.current = visit ? () => visit.current() : undefined;
          // A changed budget line has its own comparison with both values and a path to save.
          const comparison =
            change.kind === 'line' && (why === 'changed' || why === 'failed')
              ? root.current?.querySelector<HTMLElement>(
                  why === 'failed' ? '[data-created-line]' : '[data-crew-focus="line-conflict"]',
                )
              : undefined;
          if (comparison?.hasAttribute('data-created-line')) pending.current = undefined;
          flushSync(() => {
            setProblem(comparison ? undefined : why);
          });
          if (focus) (comparison ?? notice.current)?.focus();
        },
        Boolean(conflict) && !currentConflict,
      );
    } finally {
      held.current = false;
      setActive(undefined);
    }
  };
  if (!crew) return null;
  if (problem === 'identity') return <IdentityChanged notice={notice} />;
  const blocked = busy || Boolean(pending.current);
  const resumed = problem === 'signedOut' && !refusedVisit.current?.();
  const hidden =
    (problem === 'signedOut' && !resumed) || problem === 'denied' || problem === 'missing';
  const display = (el: HTMLElement | null, id: string) => {
    if (el) roles.current.set(id, el);
    else roles.current.delete(id);
  };
  const issue = problem && (
    <div className="grid justify-items-start gap-8">
      <p data-crew-focus="notice" role="alert" ref={notice} tabIndex={-1}>
        {resumed ? w.resumed : problem === 'missing' ? text.events.missing : w[problem]}
      </p>
      {problem === 'signedOut' && !resumed && <SignIn />}
      {pending.current ? (
        <Button
          variant="secondary"
          data-crew-focus="retry"
          loading={busy}
          onClick={() => {
            const entry = pending.current;
            if (entry) void submit(entry.change, entry.control, entry.success);
          }}
        >
          {text.load.retry}
        </Button>
      ) : (
        <a className={titleLink} href={location.pathname}>
          {w.reload}
        </a>
      )}
    </div>
  );
  if (hidden)
    return (
      <div ref={root} className="grid justify-items-start gap-12">
        {issue}
        <AllEvents />
      </div>
    );
  return (
    <div ref={root} className="grid grid-cols-1 gap-24">
      <Link
        to="/$chapter/events/$id"
        params={{ chapter: chapter.slug, id }}
        data-crew-focus="event"
        state={{ pressed: 'ifUnclaimed' }}
        className={titleLink}
      >
        {crew.title}
      </Link>
      {issue}
      {access.closedRoster && (
        <p
          role="status"
          tabIndex={-1}
          data-crew-focus="check-in-status"
          className="w-fit text-body-sm"
        >
          {w.checkInClosed}
        </p>
      )}
      <EventProgress
        crew={crew}
        save={submit}
        busy={blocked}
        saving={active?.kind}
        draft={drafts.wrap}
      />
      <div className="grid grid-cols-1 gap-24">
        <section
          aria-label={w.roles}
          className="grid grid-cols-1 gap-12 border-t border-line pt-16"
        >
          <h2 className="text-title-sm">{w.roles}</h2>
          {crew.roles.length ? (
            <ul aria-label={w.roles} className="divide-y divide-line">
              {crew.roles.map((role) => (
                <li
                  key={role.id}
                  className="flex flex-wrap items-center justify-between gap-8 py-8"
                >
                  <div className="grid min-w-0 max-w-full grid-cols-1 gap-4">
                    <span className="w-fit text-title-sm wrap-anywhere">{role.name}</span>
                    <span
                      data-crew-focus={role.holder === null ? undefined : 'claim-' + role.id}
                      ref={(el) => {
                        display(el, role.id);
                      }}
                      tabIndex={-1}
                      className="w-fit max-w-full text-body-sm wrap-anywhere text-ink-soft"
                    >
                      {role.holder === null ? w.open : role.holder || w.assigned}
                    </span>
                  </div>
                  {crew.rolesOpen && role.holder === null && (
                    <Button
                      dense
                      variant="secondary"
                      data-crew-focus={'claim-' + role.id}
                      aria-disabled={blocked}
                      loading={active?.kind === 'claim' && active.id === role.id}
                      onClick={(e) => void submit({ kind: 'claim', id: role.id }, e.currentTarget)}
                    >
                      {w.take}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-ink-soft">{w.emptyRoles}</p>
          )}
          {crew.budget && crew.rolesOpen && (
            <RoleForm
              state={drafts.role}
              save={submit}
              busy={blocked}
              saving={active?.kind === 'role'}
            />
          )}
        </section>
        <section
          aria-label={w.tasks}
          className="grid grid-cols-1 justify-items-start gap-12 border-t border-line pt-16"
        >
          <h2 className="text-title-sm">{w.tasks}</h2>
          {crew.tasks.length ? (
            <>
              <ul>
                {crew.tasks.map((task, index) => (
                  <li key={task.id}>
                    <Link
                      data-crew-focus={index === 0 ? 'checklist' : 'task-' + task.id}
                      ref={index === 0 ? taskLink : undefined}
                      to="/$chapter/task/$id"
                      params={{ chapter: chapter.slug, id: task.id }}
                      state={{ pressed: 'ifUnclaimed' }}
                      className={titleLink}
                    >
                      {task.title}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                to="/$chapter/$place"
                params={{ chapter: chapter.slug, place: 'board' }}
                data-crew-focus="board"
                state={{ pressed: 'ifUnclaimed' }}
                className={titleLink}
              >
                {w.board}
              </Link>
            </>
          ) : crew.budget ? (
            <>
              <p>
                <span className="text-title-sm">{w.template}</span>
                <br />
                {w.templateHelp}
              </p>
              <Button
                data-crew-focus="checklist"
                variant="secondary"
                aria-disabled={blocked}
                loading={active?.kind === 'checklist'}
                onClick={(e) => void submit({ kind: 'checklist' }, e.currentTarget)}
              >
                {w.create}
              </Button>
            </>
          ) : (
            <p className="text-body-sm text-ink-soft">{w.noTasks}</p>
          )}
        </section>
        {crew.budget && (
          <div className="border-t border-line pt-16">
            <BudgetPanel
              state={drafts.budget}
              switching={drafts.switching}
              budget={crew.budget}
              busy={blocked}
              saving={active?.kind === 'line'}
              save={submit}
            />
          </div>
        )}
      </div>
    </div>
  );
}
