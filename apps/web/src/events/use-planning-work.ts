import {
  type PlanningWork,
  type PlanningWrite,
  type EventDraft,
  type PlanningList,
  type ProposalReview,
} from '@nucleate/shared';
import { planningWorkSchema } from '@nucleate/shared/event-planning';
import { useRef } from 'react';
import { useStoredDraft } from '../use-comment-draft';

export type PlanningData = EventDraft | ProposalReview | PlanningList;
export type Receipt = NonNullable<PlanningWork['pending']>;
export const actionOf = (body: PlanningWrite) =>
  'action' in body
    ? body.action
    : 'publish' in body
      ? body.publish
        ? 'publish'
        : 'save'
      : 'create';
const empty = (): PlanningWork => ({
  submissionId: crypto.randomUUID(),
  text: '',
  fields: {},
  base: -1,
});

/** Read the chapter's own receipt. A question stays identifiable after other leads act. */
export function confirmed(receipt: Receipt, data: PlanningData) {
  const body = receipt.body;
  if ('id' in body)
    return 'items' in data && data.items.some((item) => item.id === 'draft-' + body.id);
  if ('action' in body) {
    if (!('firstLeadId' in data)) return false;
    if (body.action === 'question')
      return data.comments.some((comment) => comment.id === body.commentId);
    return (
      data.lastDecision === JSON.stringify(body) ||
      (body.action === 'approve' &&
        data.firstLeadId === body.expectedMember &&
        data.version > body.base)
    );
  }
  if (
    !('ownerId' in data) ||
    data.version !== body.base + 1 ||
    Boolean(data.publishedAt) !== body.publish
  )
    return false;
  return (
    ['title', 'description', 'location', 'audience', 'startsAt', 'endsAt', 'capacity'] as const
  ).every((key) => data[key] === body[key]);
}

export function usePlanningWork(key: string) {
  const [stored, setStored] = useStoredDraft(
    key,
    planningWorkSchema,
    (value) => !value.text && !value.pending && Object.keys(value.fields).length === 0,
    'sessionStorage',
  );
  const current = useRef<PlanningWork>(stored ?? empty());
  const write = (next: PlanningWork) => {
    current.current = next;
    setStored(next);
  };
  const editText = (text: string) => {
    write({ ...current.current, text, submissionId: crypto.randomUUID() });
  };
  const editField = (key: string, value: string, version: number) => {
    const work = current.current;
    write({
      ...work,
      base: work.base < 0 ? version : work.base,
      fields: { ...work.fields, [key]: value },
      submissionId: crypto.randomUUID(),
    });
  };
  const start = (body: PlanningWrite) => {
    const work = current.current;
    const pending = { submissionId: work.submissionId, body, fields: work.fields };
    write({ ...work, pending });
    return pending;
  };
  const finish = (receipt: Receipt) => {
    const work = current.current;
    if (work.pending?.submissionId !== receipt.submissionId) return false;
    const fields = Object.fromEntries(
      Object.entries(work.fields).filter(([key, value]) => receipt.fields[key] !== value),
    );
    const sent = receipt.body;
    write({
      ...work,
      pending: undefined,
      text: work.submissionId === receipt.submissionId ? '' : work.text,
      fields,
      base: Object.keys(fields).length && 'publish' in sent ? sent.base + 1 : -1,
      submissionId:
        work.submissionId === receipt.submissionId ? crypto.randomUUID() : work.submissionId,
    });
    return (
      Object.keys(fields).length > 0 ||
      (work.submissionId !== receipt.submissionId && Boolean(work.text))
    );
  };
  const release = () => {
    write({ ...current.current, pending: undefined });
  };
  const resolve = (base: number, keepEdits: boolean) => {
    write({
      ...current.current,
      base: keepEdits ? base : -1,
      fields: keepEdits ? current.current.fields : {},
      pending: undefined,
    });
  };
  return { value: current.current, editText, editField, start, finish, release, resolve };
}
