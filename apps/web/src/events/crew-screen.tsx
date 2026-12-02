import { type Crew } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { memberChanged, refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { titleLink } from '../ui/title-link';
import { useCrewAccess } from './crew-access';
import { crewConflict, fetchCrew } from './crew-api';
import { BudgetPanel, RoleForm, useCrewDrafts, type Action, type Save } from './crew-forms';

const w = text.crew;
function SignIn() {
  return (
    <a className={titleLink} href="/" target="_blank" rel="noopener">
      {w.signIn}
    </a>
  );
}

export default function CrewScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const access = useCrewAccess(chapter.slug, id, member.id);
  const title = useTitleTakesKeyboard();
  return (
    <Card className="grid grid-cols-1 gap-24">
      <h1 {...title} className="text-title sm:text-title-lg">
        {text.events.crew}
      </h1>
      {access.status === 'checking' ? (
        <div aria-busy className="grid gap-16">
          <div aria-hidden className="grid gap-16">
            {waitingLine(w.roles, 'text-title-sm')}
            {waitingLine(w.emptyRoles)}
            {waitingLine(w.tasks, 'text-title-sm')}
            {waitingLine(w.noTasks)}
          </div>
          <p role="status" className="sr-only">
            {text.load.waiting}
          </p>
        </div>
      ) : access.status === 'identity' ? (
        <IdentityChanged />
      ) : access.status === 'not-found' ? (
        <p>{text.events.missing}</p>
      ) : access.status !== 'ready' ? (
        <>
          {access.status === 'signed-out' && <SignIn />}
          <NotLoaded
            says={access.status === 'signed-out' ? w.signedOut : w.loadFailed}
            retry={access.check}
          />
        </>
      ) : null}
      {access.crew && <Workspace key={member.id} crew={access.crew} access={access} id={id} />}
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
  'signedOut' | 'identity' | 'taken' | 'changed' | 'maximum' | 'denied' | 'failed' | 'missing';
function Workspace({
  id,
  crew,
  access,
}: {
  id: string;
  crew: Crew;
  access: ReturnType<typeof useCrewAccess>;
}) {
  const { chapter, member } = useMe();
  const { setCrew } = access;
  const [active, setActive] = useState<Action>();
  const busy = Boolean(active);
  const scope = JSON.stringify([chapter.slug, member.id, id]);
  const drafts = useCrewDrafts(scope, crew.budget?.currency ?? 'none');
  const [problem, setProblem] = useState<Problem>();
  const refusedAt = useRef(0);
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
  const here = () => root.current !== null;
  const submit: Save = async (change, control, success) => {
    if (held.current || (pending.current && pending.current.change !== change)) return;
    const ticket = access.revision.current;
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
      if (!(await access.afterReturn(ticket, true))) return;
      const focus = actionFocus();
      pending.current = undefined;
      flushSync(() => {
        if (ticket === access.revision.current) setCrew(updated);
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
      if (focus && change.kind === 'checklist') taskLink.current?.focus();
    } catch (error) {
      const conflict = await crewConflict(error);
      if (!(await access.afterReturn(ticket, false))) return;
      const refusal = refusalOf(error);
      const reasons = {
        'signed-out': 'signedOut',
        'not-allowed': 'denied',
        'not-found': 'missing',
        failed: 'failed',
        unusable: 'failed',
      } as const;
      const why = memberChanged(error) ? 'identity' : (conflict ?? reasons[refusal]);
      if (why === 'signedOut' || why === 'failed') pending.current = { change, control, success };
      else pending.current = undefined;
      const beforeRefresh = actionFocus();
      if (conflict && !(await access.refresh())) return;
      if (!here()) return;
      const focus = actionFocus() || (beforeRefresh && document.activeElement === document.body);
      refusedAt.current = access.revision.current;
      flushSync(() => {
        setProblem(why);
      });
      if (focus) notice.current?.focus();
    } finally {
      held.current = false;
      setActive(undefined);
    }
  };
  if (access.status !== 'ready') return null;
  if (problem === 'identity') return <IdentityChanged notice={notice} />;
  const blocked = busy || Boolean(pending.current);
  const resumed = problem === 'signedOut' && access.revision.current !== refusedAt.current;
  const hidden =
    (problem === 'signedOut' && !resumed) || problem === 'denied' || problem === 'missing';
  const display = (el: HTMLElement | null, id: string) => {
    if (el) roles.current.set(id, el);
    else roles.current.delete(id);
  };
  return (
    <div ref={root} className="grid grid-cols-1 gap-24">
      <Link
        to="/$chapter/events/$id"
        params={{ chapter: chapter.slug, id }}
        state={{ pressed: 'ifUnclaimed' }}
        className={titleLink}
      >
        {crew.title}
      </Link>
      {problem && (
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
      )}
      <div hidden={hidden} className={hidden ? 'hidden' : 'grid grid-cols-1 gap-24'}>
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
                  <div className="grid gap-4">
                    <strong className="w-fit wrap-anywhere">{role.name}</strong>
                    <span
                      data-crew-focus={role.holder === null ? undefined : 'claim-' + role.id}
                      ref={(el) => {
                        display(el, role.id);
                      }}
                      tabIndex={-1}
                      className="w-fit text-body-sm text-ink-soft"
                    >
                      {role.holder === null ? w.open : role.holder || w.assigned}
                    </span>
                  </div>
                  {role.holder === null && (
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
          {crew.budget && (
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
                      data-crew-focus={index === 0 ? 'checklist' : undefined}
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
                state={{ pressed: 'ifUnclaimed' }}
                className={titleLink}
              >
                {w.board}
              </Link>
            </>
          ) : crew.budget ? (
            <>
              <p>
                <strong>{w.template}</strong>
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
