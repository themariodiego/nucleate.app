import { type Crew } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { memberChanged, refusalOf, useAnswer } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { titleLink } from '../ui/title-link';
import { crewConflict, fetchCrew } from './crew-api';
import { BudgetPanel, RoleForm, type Action, type Save } from './crew-forms';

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
  const result = useAnswer(() => fetchCrew(chapter.slug, id));
  const title = useTitleTakesKeyboard();
  return (
    <Card className="grid grid-cols-1 gap-24">
      <h1 {...title} className="text-title sm:text-title-lg">
        {text.events.crew}
      </h1>
      {result.state === 'loading' ? (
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
      ) : result.state === 'refused' ? (
        result.refusal === 'not-found' ? (
          <p>{text.events.missing}</p>
        ) : (
          <>
            {result.refusal === 'signed-out' && <SignIn />}
            <NotLoaded
              says={result.refusal === 'signed-out' ? w.signedOut : w.loadFailed}
              retry={result.retry}
            />
          </>
        )
      ) : result.data.memberId !== member.id ? (
        <IdentityChanged />
      ) : (
        <Workspace key={member.id} initial={result.data} id={id} />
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
      <a className={titleLink} href={location.pathname}>
        {w.reopen}
      </a>
    </div>
  );
}
type Problem =
  'signedOut' | 'identity' | 'taken' | 'changed' | 'maximum' | 'denied' | 'failed' | 'missing';
function Workspace({ id, initial }: { id: string; initial: Crew }) {
  const { chapter, member } = useMe();
  const [crew, setCrew] = useState(initial);
  const [active, setActive] = useState<Action>();
  const busy = Boolean(active);
  const scope = JSON.stringify([chapter.slug, member.id, id]);
  const [problem, setProblem] = useState<Problem>();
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
    held.current = true;
    setActive(change);
    try {
      const updated = await fetchCrew(chapter.slug, id, { ...change, expectedMember: member.id });
      if (!here()) return;
      const focus =
        document.activeElement === control ||
        notice.current?.parentElement?.contains(document.activeElement) === true;
      pending.current = undefined;
      flushSync(() => {
        setCrew(updated);
        setProblem(undefined);
      });
      success?.(focus);
      if (focus && change.kind === 'claim') roles.current.get(change.id)?.focus();
      if (focus && change.kind === 'checklist') taskLink.current?.focus();
    } catch (error) {
      if (!here()) return;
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
      if (why === 'signedOut' || why === 'failed') pending.current = { change, control, success };
      else pending.current = undefined;
      if (conflict) {
        try {
          const fresh = await fetchCrew(chapter.slug, id);
          if (!here()) return;
          if (fresh.memberId !== member.id) {
            flushSync(() => {
              setProblem('identity');
            });
            if (document.activeElement === document.body) notice.current?.focus();
            return;
          }
          setCrew(fresh);
        } catch {
          /* The edit is kept, and a reload can read the latest entry. */
        }
      }
      if (!here()) return;
      const focus =
        document.activeElement === control ||
        notice.current?.parentElement?.contains(document.activeElement);
      flushSync(() => {
        setProblem(why);
      });
      if (focus) notice.current?.focus();
    } finally {
      held.current = false;
      setActive(undefined);
    }
  };
  if (problem === 'identity') return <IdentityChanged notice={notice} />;
  const blocked = busy || Boolean(pending.current);
  const hidden = problem === 'signedOut' || problem === 'denied' || problem === 'missing';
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
          <p role="alert" ref={notice} tabIndex={-1}>
            {problem === 'missing' ? text.events.missing : w[problem]}
          </p>
          {problem === 'signedOut' && <SignIn />}
          {pending.current ? (
            <Button
              variant="secondary"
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
            <RoleForm scope={scope} save={submit} busy={blocked} saving={active?.kind === 'role'} />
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
              scope={scope}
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
