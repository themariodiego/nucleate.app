import {
  can,
  createDraftSchema,
  decisionSchema,
  draftSchema,
  planningListSchema,
  reviewSchema,
  timeZoneOrDevice,
  type Decision,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useRef, useState } from 'react';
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
import { DraftEditor } from './draft-editor';
import { layout, ProposalLink, title } from './proposal-index';
import { ProposalMemberChanged } from './proposal-sign-in';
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
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [submission, setSubmission] = useState(() => crypto.randomUUID());
  const edits = useRef<{ base: number; values: Record<string, string> }>({ base: -1, values: {} });
  const write = async (method: string, body: unknown, success = '') => {
    const ticket = guard.ticket();
    if (!ticket || busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage('');
    try {
      await ask(path, method, body);
      await ticket.resume(() => {
        setInput('');
        setSubmission(crypto.randomUUID());
        edits.current = { base: -1, values: {} };
        setMessage(success);
        guard.check();
      }, true);
    } catch (error) {
      if (memberChanged(error)) {
        guard.check();
        return;
      }
      await ticket.resume(() => {
        const stale = responseStatus(error) === 409;
        if (stale) edits.current = { base: -1, values: {} };
        setMessage(stale ? words.conflict : words.failed);
        guard.check();
      }, true);
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  const data = state.kind === 'ready' ? state.data : undefined;
  const review = data && 'firstLeadId' in data ? data : undefined;
  const decide = (action: Decision['action']) => {
    if (!review) return;
    const read = decisionSchema.safeParse({
      base: review.version,
      expectedMember: member.id,
      action,
      ...(action !== 'approve' && { message: input }),
    });
    if (!read.success) {
      setMessage(words.noteRequired);
      return;
    }
    void write('POST', read.data);
  };
  const draft = data && 'ownerId' in data ? data : undefined;
  const missing = state.kind === 'refused' && refusalOf(state.error) === 'not-found';
  return (
    <Card className={layout} aria-busy={state.kind === 'checking' || undefined}>
      <h1 {...heading} className={title}>
        {review?.title ?? draft?.title ?? (missing ? words.unavailable : section)}
      </h1>
      {state.kind === 'checking' && <p role="status">{text.load.waiting}</p>}
      {state.kind === 'changed' && <ProposalMemberChanged />}
      {state.kind === 'refused' && !missing && (
        <NotLoaded says={words.readFailed} retry={guard.check} />
      )}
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
                  id: submission,
                  expectedMember: member.id,
                  title: input,
                });
                if (data.success) void write('POST', data.data);
              }}
            >
              <Field
                label={words.draftTitle}
                required
                maxLength={160}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                }}
              />
              <Button type="submit" disabled={!input.trim() || pending}>
                {words.create}
              </Button>
            </form>
          )}
        </>
      )}
      {review && (
        <>
          <p className="w-fit text-body-sm">{words.proposer(review.proposer || words.unnamed)}</p>
          <ProposalSummary proposal={review} zone={timeZoneOrDevice(member.timeZone)} />
          {review.status !== 'approved' && review.status !== 'declined' && (
            <section className="grid gap-16 border-t border-line pt-16">
              {review.doubleApproval && <p className="text-body-sm">{words.needsSecond}</p>}
              <TextArea
                label={words.message}
                maxLength={2000}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                }}
              />
              <div className="flex flex-wrap gap-12">
                <Button
                  disabled={pending || review.firstLeadId === member.id}
                  onClick={() => {
                    decide('approve');
                  }}
                >
                  {words.approve}
                </Button>
                {review.status !== 'second' && (
                  <Button
                    variant="secondary"
                    disabled={pending}
                    onClick={() => {
                      decide('question');
                    }}
                  >
                    {words.ask}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  disabled={pending}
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
          pending={pending}
          edits={edits}
          write={(body) => void write('PUT', body, body.publish ? words.published : words.saved)}
        />
      )}
      {data && message && (
        <p role="status" className="w-fit text-body-sm">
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
