import {
  can,
  createDraftSchema,
  decisionSchema,
  draftSchema,
  planningListSchema,
  reviewSchema,
  timeZoneOrDevice,
  type Decision,
  type PlanningWrite,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ask, memberChanged, refusalOf, responseStatus } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Field, TextArea } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';
import { titleLink } from '../ui/title-link';
import { useTabMember } from '../use-tab-member';
import { actionOf, confirmed, usePlanningWork, type Receipt } from './use-planning-work';
import { PlanningWaiting } from './planning-waiting';
import { keyboardIsOnPage } from '../ui/keyboard';
import { DraftEditor } from './draft-editor';
import { layout, ProposalLink, title } from './proposal-index';
import { ProposalMemberChanged, ProposalSignIn } from './proposal-sign-in';
import { ProposalSummary } from './proposal-summary';

const words = text.planning;
interface Props {
  desk: 'proposal-reviews' | 'event-drafts';
  id: string | undefined;
}

function Workspace({ desk, id }: Props) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const reviewing = desk === 'proposal-reviews';
  const path = '/api/c/' + chapter.slug + '/' + desk + (id ? '/' + encodeURIComponent(id) : '');
  const to = reviewing ? '/$chapter/events/review/{-$id}' : '/$chapter/events/drafts/{-$id}';
  const section = reviewing ? words.reviews : words.drafts;
  const verify = useCallback(
    async (_slug: string, expected: string) => {
      const schema = !id
        ? planningListSchema
        : desk === 'proposal-reviews'
          ? reviewSchema
          : draftSchema;
      const data = schema.parse(
        await (await ask(path, 'GET', undefined, { 'X-Expected-Member': expected })).json(),
      );
      return { memberId: data.memberId, data };
    },
    [path, id, desk],
  );
  const { state, guard } = useTabMember(chapter.slug, member.id, verify);
  const work = usePlanningWork(
    JSON.stringify(['planning', chapter.slug, member.id, desk, id ?? '']),
  );
  const input = work.value.text;
  const [message, setMessage] = useState('');
  const [noteError, setNoteError] = useState(false);
  const note = useRef<HTMLTextAreaElement>(null);
  const [pending, setPending] = useState<string>();
  const busy = useRef(false);
  const result = useRef<HTMLParagraphElement>(null);
  const activating = useRef<Element | null>(null);
  const focusAfter = useRef(false);
  const data = state.kind === 'ready' ? state.data : undefined;
  const say = (value: string) => {
    const active = document.activeElement;
    focusAfter.current = active === activating.current || keyboardIsOnPage();
    setMessage(value);
  };
  const success = (receipt: Receipt) => {
    const action = actionOf(receipt.body);
    work.finish(receipt);
    const messages = {
      approve: words.approved,
      decline: words.declined,
      question: words.asked,
      create: words.created,
      save: words.saved,
      publish: words.published,
    };
    say(messages[action]);
  };
  const receipt = work.value.pending;
  // A response may have been lost or arrived while this route was closed. Only the verified
  // resource can settle that earlier request. Its generation stays distinct from later typing.
  useLayoutEffect(() => {
    if (!data || !receipt || busy.current) return;
    if (confirmed(receipt, data)) success(receipt);
    else if ('base' in receipt.body && 'version' in data && data.version !== receipt.body.base) {
      work.release();
      say(words.conflict);
    }
  });
  useLayoutEffect(() => {
    if (!data || !message || !focusAfter.current || !result.current) return;
    focusAfter.current = false;
    result.current.focus({ preventScroll: true });
    result.current.scrollIntoView({ block: 'center' });
  }, [data, message]);
  const perform = async (sent: Receipt) => {
    const ticket = guard.ticket();
    if (!ticket || busy.current) return;
    busy.current = true;
    activating.current = document.activeElement;
    setMessage('');
    setPending(actionOf(sent.body));
    let outcome: 'saved' | 'unconfirmed' | 'conflict' = 'saved';
    try {
      try {
        await ask(path, 'publish' in sent.body ? 'PUT' : 'POST', sent.body);
      } catch (error) {
        if (memberChanged(error) || refusalOf(error) === 'signed-out') {
          guard.check();
          return;
        }
        outcome = responseStatus(error) === 409 ? 'conflict' : 'unconfirmed';
      }
      if (!(await ticket.resume(() => undefined, true))) return;
      const reading = guard.ticket();
      if (!reading) return;
      const answer = await verify(chapter.slug, member.id);
      if (!reading.update(answer)) {
        guard.check();
        return;
      }
      if (outcome === 'saved' || confirmed(sent, answer.data)) success(sent);
      else if (outcome === 'conflict') {
        work.release();
        say(words.conflict);
      } else say(words.failed);
    } catch {
      guard.check();
    } finally {
      busy.current = false;
      setPending(undefined);
    }
  };
  const write = (body: PlanningWrite) => {
    if (!guard.ticket() || busy.current || receipt) return;
    void perform(work.start(body));
  };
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
    <Card className={layout} aria-busy={state.kind === 'checking' || undefined}>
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
          editing={work.editField}
          rebase={() => {
            work.rebase(draft.version);
            setMessage('');
          }}
          write={write}
        />
      )}
      {data && receipt && !pending && (
        <Button variant="secondary" onClick={() => void perform(receipt)}>
          {words.retryPrevious}
        </Button>
      )}
      {data && message && (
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

export default function PlanningPage(props: Props) {
  const { chapter, member } = useMe();
  return <Workspace key={[chapter.slug, member.id, props.desk, props.id].join('/')} {...props} />;
}
