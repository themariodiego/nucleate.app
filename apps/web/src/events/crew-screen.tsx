import { useChapterRecovery } from '../shell/chapter-route';
import { Link } from '@tanstack/react-router';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChapterCovered, memberChanged, refusalOf } from '../api';
import { ShellProfile } from '../shell/profile-visit';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { crewWords as w, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { CrewWaiting } from './crew-waiting';
import { titleLink } from '../ui/title-link';
import { useCrewAccess } from './crew-access';
import { crewConflict, fetchCrew } from './crew-api';
import { BudgetPanel, RoleForm, useCrewDrafts, type Action, type Save } from './crew-forms';

import { EventProgress } from './event-wrap';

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
        <IdentityChanged fromWrite={access.refusedWrite.current} />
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

function IdentityChanged({ fromWrite }: { fromWrite: boolean }) {
  const recovery = useChapterRecovery(true, true);
  const notice = (
    <div className="grid justify-items-start gap-8">
      <p
        data-chapter-recovery-focus={fromWrite || undefined}
        data-crew-focus={fromWrite ? 'recovery' : undefined}
        tabIndex={-1}
        role="alert"
      >
        {w.identity}
      </p>
      <a
        className={titleLink}
        data-crew-focus={fromWrite ? undefined : 'recovery'}
        href={location.pathname}
      >
        {w.reopen}
      </a>
    </div>
  );
  return recovery(
    notice,
    <div className="grid gap-16">
      <h1 className="text-title sm:text-title-lg">{text.events.crew}</h1>
      {notice}
    </div>,
  );
}
type Problem =
  | 'signedOut'
  | 'taken'
  | 'changed'
  | 'maximum'
  | 'denied'
  | 'failed'
  | 'missing'
  | 'closed'
  | 'published';
interface Entry {
  change: Action;
  control: HTMLElement | null;
  success?: ((focus: boolean) => void) | undefined;
}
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
  const covered = useContext(ChapterCovered);
  const profile = useContext(ShellProfile);
  const recovery = useChapterRecovery(true, true);
  const [active, setActive] = useState<Action>();
  const busy = Boolean(active);
  const scope = JSON.stringify([chapter.slug, member.id, id]);
  const drafts = useCrewDrafts(scope, currency);
  const [problem, setProblem] = useState<Problem>();
  const [unconfirmedCheckIn, setUnconfirmedCheckIn] = useState(false);
  const refusedVisit = useRef<(() => boolean) | undefined>(undefined);
  const pending = useRef<Entry | undefined>(undefined);
  const notice = useRef<HTMLParagraphElement>(null);
  const held = useRef<Entry | undefined>(undefined);
  const roles = useRef(new Map<string, HTMLElement>());
  const taskLink = useRef<HTMLAnchorElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // A verified report settles publication even if its write is still in flight.
  // A matching line ID can likewise settle a lost budget creation receipt.
  useLayoutEffect(() => {
    const entry = pending.current ?? held.current;
    // A verified closed roster ends the opportunity to retry. Its final count is authoritative
    // even if an individual write succeeded and its reply was lost.
    if (crew?.checkIn) setUnconfirmedCheckIn(false);
    if (entry?.change.kind === 'attendance' && crew?.checkIn === null) {
      pending.current = undefined;
      held.current = undefined;
      setActive(undefined);
      setProblem(undefined);
      setUnconfirmedCheckIn(true);
      return;
    }
    const wrap = crew?.wrapUp;
    if (entry?.change.kind === 'wrap' && wrap) {
      const { attended, worked, change } = entry.change;
      if (attended === wrap.attended && worked === wrap.worked && change === wrap.change)
        entry.success?.(false);
      pending.current = undefined;
      held.current = undefined;
      setActive(undefined);
      setProblem(undefined);
      return;
    }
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
    const entry = { change, control, success };
    held.current = entry;
    setActive(change);
    try {
      const updated = await fetchCrew(chapter.slug, id, { ...change, expectedMember: member.id });
      if (held.current !== entry) return;
      await ticket.resume((sameVisit) => {
        if (held.current !== entry) return;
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
      if (held.current !== entry) return;
      if (memberChanged(error)) {
        if (ticket.current()) {
          access.refusedWrite.current = true;
          guard.deny(error);
        }
        return;
      }
      const refusal = refusalOf(error);
      const reasons = {
        'signed-out': 'signedOut',
        'not-allowed': 'denied',
        'not-found': 'missing',
        'too-many-requests': 'failed',
        failed: 'failed',
        unusable: 'failed',
      } as const;
      const why = conflict ?? reasons[refusal];
      const beforeRefresh = actionFocus();
      const currentConflict = Boolean(conflict && ticket.current());
      if (currentConflict) guard.check();
      await ticket.resume(
        () => {
          if (held.current !== entry) return;
          if (why === 'signedOut' || why === 'failed') pending.current = entry;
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
      ticket.report(error);
    } finally {
      if (held.current === entry) {
        held.current = undefined;
        setActive(undefined);
      }
    }
  };

  async function retry() {
    const entry = pending.current;
    if (!entry) return;
    if (covered || !guard.ticket()) {
      try {
        await profile.read(chapter.slug, member.id, () => true);
      } catch {
        return;
      }
      if (!(await guard.verifyNow())) return;
      if (document.activeElement === document.body) notice.current?.focus();
    }
    void submit(entry.change, entry.control, entry.success);
  }

  const blocked = busy || Boolean(pending.current);
  const resumed = problem === 'signedOut' && crew && !covered && !refusedVisit.current?.();
  const hidden =
    (problem === 'signedOut' && !resumed) || problem === 'denied' || problem === 'missing';
  const display = (el: HTMLElement | null, id: string) => {
    if (el) roles.current.set(id, el);
    else roles.current.delete(id);
  };
  const actionNotice = pending.current?.change.kind;
  const noticePrefix =
    actionNotice === 'attendance' ? 'attendee-' : actionNotice === 'wrap' ? 'wrap-' : '';
  const issue = problem && (
    <div className="grid justify-items-start gap-8">
      <p
        data-chapter-recovery-focus={hidden || undefined}
        data-crew-focus={noticePrefix + 'notice'}
        role="alert"
        ref={notice}
        tabIndex={-1}
      >
        {resumed ? w.resumed : problem === 'missing' ? text.events.missing : w[problem]}
      </p>
      {problem === 'signedOut' && !resumed && <SignIn />}
      {pending.current ? (
        <Button
          variant="secondary"
          data-crew-focus={noticePrefix + 'retry'}
          loading={busy}
          onClick={() => void retry()}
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
    return recovery(
      <div ref={root} className="grid justify-items-start gap-12">
        {issue}
        <AllEvents />
      </div>,
      <div className="grid gap-16">
        <h1 className="text-title sm:text-title-lg">{text.events.crew}</h1>
        {issue}
        <AllEvents />
      </div>,
    );
  if (!crew) return null;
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
      {access.lostRoster && (
        <p
          role="status"
          tabIndex={-1}
          data-crew-focus="check-in-status"
          className="w-fit text-body-sm"
        >
          {unconfirmedCheckIn
            ? w.unconfirmedCheckIn
            : crew.rolesOpen
              ? w.checkInUnavailable
              : w.checkInClosed}
          {unconfirmedCheckIn && crew.wrapCount !== null && ' ' + w.checked(crew.wrapCount) + '.'}
        </p>
      )}
      <EventProgress crew={crew} save={submit} busy={blocked} saving={active} draft={drafts.wrap} />
      <div className="grid grid-cols-1 gap-24">
        <section
          aria-label={text.crew.roles}
          className="grid grid-cols-1 gap-12 border-t border-line pt-16"
        >
          <h2 className="text-title-sm">{text.crew.roles}</h2>
          {crew.roles.length ? (
            <ul aria-label={text.crew.roles} className="divide-y divide-line">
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
          aria-label={text.crew.tasks}
          className="grid grid-cols-1 justify-items-start gap-12 border-t border-line pt-16"
        >
          <h2 className="text-title-sm">{text.crew.tasks}</h2>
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
