import { can, timeZoneOrDevice, type Decision } from '@nucleate/shared';
import { createDraftSchema, decisionSchema } from '@nucleate/shared/event-planning';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { refusalOf } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { planningWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Field, TextArea } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';
import { titleLink } from '../ui/title-link';
import { usePlanningWorkspace, type PlanningRoute } from './use-planning-workspace';
import { PlanningWaiting } from './planning-waiting';
import { DraftEditor } from './draft-editor';
import { layout, ProposalLink, title } from './proposal-index';
import { ProposalMemberChanged, ProposalSignIn } from './proposal-sign-in';
import { ProposalSummary } from './proposal-summary';

function Workspace({ desk, id }: PlanningRoute) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const reviewing = desk === 'proposal-reviews';
  const to = reviewing ? '/$chapter/events/review/{-$id}' : '/$chapter/events/drafts/{-$id}';
  const section = reviewing ? text.planning.reviews : text.planning.drafts;
  const {
    scope,
    state,
    guard,
    work,
    data,
    message,
    setMessage,
    pending,
    result,
    receipt,
    perform,
    write,
  } = usePlanningWorkspace(chapter.slug, member.id, { desk, id });
  const input = work.value.text;
  const [noteError, setNoteError] = useState(false);
  const note = useRef<HTMLTextAreaElement>(null);
  const typeText = (value: string) => {
    work.editText(value);
    setNoteError(false);
    setMessage('');
  };
  const review = data && 'firstLeadId' in data ? data : undefined;
  const decide = (action: Decision['action']) => {
    if (!review) return;
    const read = decisionSchema.safeParse({
      base: review.version,
      expectedMember: member.id,
      action,
      ...(action !== 'approve' && { message: input }),
      ...(action === 'question' && { commentId: crypto.randomUUID() }),
    });
    if (!read.success) {
      setNoteError(true);
      note.current?.focus();
      return;
    }
    write(read.data);
  };
  const draft = data && 'ownerId' in data ? data : undefined;
  const missing = state.kind === 'refused' && refusalOf(state.error) === 'not-found';
  return (
    <Card ref={scope} className={layout} aria-busy={state.kind === 'checking' || undefined}>
      <h1 {...heading} className={title}>
        {review?.title ?? draft?.title ?? (missing ? words.unavailable : section)}
      </h1>
      {state.kind === 'checking' && (
        <PlanningWaiting
          review={reviewing}
          detail={Boolean(id)}
          canCreate={can(member, 'review-proposals')}
        />
      )}
      {state.kind === 'changed' && <ProposalMemberChanged focus />}
      {state.kind === 'refused' &&
        !missing &&
        (refusalOf(state.error) === 'signed-out' ? (
          <ProposalSignIn item={id ?? ''} section={reviewing ? 'review' : 'drafts'} focus />
        ) : (
          <NotLoaded says={words.readFailed} retry={guard.check} />
        ))}
      {data && 'items' in data && (
        <>
          {data.items.length ? (
            <ul aria-label={section} className="grid divide-y divide-line">
              {data.items.map((item) => (
                <li key={item.id} className="min-w-0 py-8">
                  <Link
                    className={titleLink}
                    to={to}
                    params={{ chapter: chapter.slug, id: item.id }}
                    state={{ pressed: 'ifUnclaimed' }}
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>{reviewing ? words.noReviews : words.noDrafts}</EmptyState>
          )}
          {!reviewing && can(member, 'review-proposals') && (
            <form
              className="grid gap-12"
              onSubmit={(e) => {
                e.preventDefault();
                const data = createDraftSchema.safeParse({
                  id: work.value.submissionId,
                  expectedMember: member.id,
                  title: input,
                });
                if (data.success) write(data.data);
              }}
            >
              <Field
                label={words.draftTitle}
                data-member-focus="draft-title"
                required
                maxLength={160}
                value={input}
                onChange={(e) => {
                  typeText(e.target.value);
                }}
              />
              <Button
                type="submit"
                aria-disabled={!input.trim() || Boolean(pending ?? receipt)}
                loading={pending === 'create'}
              >
                {words.create}
              </Button>
            </form>
          )}
        </>
      )}
      {review && (
        <>
          <p className="w-fit max-w-full text-body-sm wrap-anywhere">
            {words.proposer(review.proposer || words.unnamed)}
          </p>
          <ProposalSummary proposal={review} zone={timeZoneOrDevice(member.timeZone)} />
          {review.status !== 'approved' && review.status !== 'declined' && (
            <section className="grid gap-16 border-t border-line pt-16">
              {review.doubleApproval && <p className="text-body-sm">{words.needsSecond}</p>}
              <TextArea
                ref={note}
                data-member-focus="decision-message"
                error={noteError ? words.noteRequired : undefined}
                label={words.message}
                maxLength={2000}
                value={input}
                onChange={(e) => {
                  typeText(e.target.value);
                }}
              />
              <div className="flex flex-wrap gap-12">
                <Button
                  data-member-focus="approve"
                  loading={pending === 'approve'}
                  aria-disabled={Boolean(pending ?? receipt) || review.firstLeadId === member.id}
                  onClick={() => {
                    decide('approve');
                  }}
                >
                  {words.approve}
                </Button>
                <Button
                  variant="secondary"
                  aria-disabled={Boolean(pending ?? receipt)}
                  data-member-focus="question"
                  loading={pending === 'question'}
                  onClick={() => {
                    decide('question');
                  }}
                >
                  {words.ask}
                </Button>
                <Button
                  variant="secondary"
                  aria-disabled={Boolean(pending ?? receipt)}
                  data-member-focus="decline"
                  loading={pending === 'decline'}
                  onClick={() => {
                    decide('decline');
                  }}
                >
                  {words.decline}
                </Button>
              </div>
            </section>
          )}
        </>
      )}
      {draft && (
        <DraftEditor
          draft={draft}
          pending={pending ?? (receipt ? 'unconfirmed' : undefined)}
          work={work.value}
          result={result}
          editing={work.editField}
          resolve={(keepEdits) => {
            work.resolve(draft.version, keepEdits);
            setMessage(keepEdits ? words.selectedEdits : text.planning.selectedSaved);
          }}
          write={write}
        />
      )}
      {data && pending && (
        <p role="status" className="w-fit text-body-sm">
          {words.pending[pending]}
        </p>
      )}
      {data && receipt && !pending && (
        <Button variant="secondary" onClick={() => void perform(receipt)}>
          {words.retryPrevious}
        </Button>
      )}
      {data &&
        message &&
        !(
          draft &&
          message === words.conflict &&
          work.value.base >= 0 &&
          work.value.base !== draft.version
        ) && (
          <p ref={result} tabIndex={-1} role="status" className="w-fit text-body-sm">
            {message}
          </p>
        )}
      <div className="flex flex-wrap gap-x-24">
        {id && (
          <Link
            className={titleLink}
            to={to}
            params={{ chapter: chapter.slug }}
            state={{ pressed: 'ifUnclaimed' }}
          >
            {section}
          </Link>
        )}
        <ProposalLink chapter={chapter.slug} to="events" />
      </div>
    </Card>
  );
}

export default function PlanningPage(props: PlanningRoute) {
  const { chapter, member } = useMe();
  return <Workspace key={[chapter.slug, member.id, props.desk, props.id].join('/')} {...props} />;
}
