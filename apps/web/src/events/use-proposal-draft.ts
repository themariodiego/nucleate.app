import { proposalDraftSchema } from '@nucleate/shared';
import { useLayoutEffect } from 'react';
import { useStoredDraft } from '../use-comment-draft';

const receipts = new EventTarget();

const keyFor = (chapter: string, memberId: string) => 'proposal:' + chapter + ':' + memberId;

/** Confirmed POSTs can arrive after the originating editor has left this route. */
export function onProposalReceipt(chapter: string, memberId: string, take: (id: string) => void) {
  const key = keyFor(chapter, memberId);
  const received = (event: Event) => {
    if (event instanceof CustomEvent && typeof event.detail === 'string') take(event.detail);
  };
  receipts.addEventListener(key, received);
  return () => {
    receipts.removeEventListener(key, received);
  };
}

/** A resumed form may already be displaying the generation its earlier request just submitted. */
export function useProposalDraft(chapter: string, memberId: string) {
  const key = keyFor(chapter, memberId);
  const [draft, write, clear] = useStoredDraft(
    key,
    proposalDraftSchema,
    undefined,
    'sessionStorage',
  );
  useLayoutEffect(() => onProposalReceipt(chapter, memberId, clear), [chapter, memberId, clear]);
  const confirm = (id: string) => {
    clear(id);
    receipts.dispatchEvent(new CustomEvent(key, { detail: id }));
  };
  return [draft, write, confirm] as const;
}
