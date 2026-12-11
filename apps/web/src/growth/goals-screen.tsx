import { can } from '@nucleate/shared';
import { canAddGoal, goalLimits } from '@nucleate/shared/goals';
import { Link } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { goalWords as words, text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { KeyboardPlace } from '../ui/keyboard-place';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { GoalItem } from './goal-item';
import { AddGoalForm, blankGoalDraft, SharedGoalsCard, type GoalDraft } from './goal-parts';
import { goalsApi } from './goals-api';

const titleType = 'text-title sm:text-title-lg';

function BackToGrowth() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'growth' }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.back}
    </Link>
  );
}

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-12">
      {waitingLine(words.addHeading, 'text-title-sm')}
      {waitingLine(words.forThisSeason, 'text-body-sm')}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

/**
 * `/<chapter>/growth/goals`: Season goals (story 9.2, R20).
 * Keeps private goals off-document whenever the tab is covered or member verification is pending
 * via `VerifiedPanel`. Always renders the `<h1>` landmark, including on load failures.
 */
export function GoalsScreen() {
  const { chapter, member } = useMe();
  const headingProps = useTitleTakesKeyboard();
  const loaded = useMemberRows(chapter.slug, member.id, goalsApi.read);
  const data = loaded.state === 'ready' ? loaded.data : undefined;
  const panel = { ticket: loaded.guard.ticket, data };
  const maySeeShared = can(member, 'see-shared-goals');

  const [draft, setDraft] = useState<GoalDraft>(blankGoalDraft);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);

  const pageHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const addInputRef = useRef<HTMLTextAreaElement | null>(null);
  const goalHeadings = useRef(new Map<string, HTMLHeadingElement | null>());
  const focusAfterDelete = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    setDraft(blankGoalDraft);
    setCreating(false);
    creatingRef.current = false;
  }, [chapter.slug, member.id]);

  useLayoutEffect(() => {
    if (focusAfterDelete.current === undefined) return;
    const targetId = focusAfterDelete.current;
    focusAfterDelete.current = undefined;
    const target =
      (targetId ? goalHeadings.current.get(targetId) : null) ??
      addInputRef.current ??
      pageHeadingRef.current;
    target?.focus();
  }, [data?.goals]);

  const handleBeforeDelete = (goalId: string) => {
    const goalsList = data?.goals ?? [];
    const index = goalsList.findIndex((g) => g.id === goalId);
    const neighbor = goalsList[index + 1] ?? goalsList[index - 1];
    focusAfterDelete.current = neighbor?.id ?? null;
  };

  return (
    <>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-8">
        <BackToGrowth />
        <div className="grid grid-cols-1 gap-24">
          <div className="grid grid-cols-1 gap-8">
            <h1
              ref={(el) => {
                pageHeadingRef.current = el;
                headingProps.ref(el);
              }}
              tabIndex={-1}
              className={titleType}
            >
              {words.title}
            </h1>
            <p className="text-body-sm text-ink-soft">
              {data?.season ? words.forSeason(data.season.name) : words.forThisSeason}
            </p>
            {data && (
              <p className="text-body-sm text-ink-soft">
                {words.count(data.goals.length, goalLimits.maxPerSeason)}
              </p>
            )}
          </div>

          <VerifiedPanel key={member.id} {...panel} keepsSheets fallback={null}>
            {(goalsData) => (
              <div className="grid grid-cols-1 gap-24">
                {goalsData.goals.length === 0 ? (
                  <EmptyState>{words.none}</EmptyState>
                ) : (
                  <ul aria-label={words.list} className="grid grid-cols-1 divide-y divide-line">
                    {goalsData.goals.map((goal) => (
                      <GoalItem
                        key={goal.id}
                        goal={goal}
                        availableTasks={goalsData.availableTasks}
                        loaded={loaded}
                        headingRef={(el) => {
                          if (el) goalHeadings.current.set(goal.id, el);
                          else goalHeadings.current.delete(goal.id);
                        }}
                        onBeforeDelete={handleBeforeDelete}
                      />
                    ))}
                  </ul>
                )}

                <KeyboardPlace>
                  {canAddGoal(goalsData.goals.length) ? (
                    <AddGoalForm
                      draft={draft}
                      onDraftChange={setDraft}
                      creating={creating}
                      creatingRef={creatingRef}
                      onCreatingChange={setCreating}
                      loaded={loaded}
                      inputRef={addInputRef}
                    />
                  ) : (
                    <p
                      tabIndex={-1}
                      className="border-t border-line pt-16 text-body-sm text-ink-soft"
                    >
                      {words.limitReached}
                    </p>
                  )}
                </KeyboardPlace>
              </div>
            )}
          </VerifiedPanel>

          {loaded.state === 'loading' && waiting}
          {loaded.state === 'refused' && <NotLoaded says={words.failed} retry={loaded.retry} />}
        </div>
      </Card>

      {maySeeShared && (
        <VerifiedPanel key={member.id} {...panel} fallback={null}>
          {(goalsData) => <SharedGoalsCard sharedGoals={goalsData.sharedGoals} />}
        </VerifiedPanel>
      )}
    </>
  );
}
