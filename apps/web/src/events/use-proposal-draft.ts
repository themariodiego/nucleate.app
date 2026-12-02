import { proposalDraftSchema } from '@nucleate/shared';
import { useLayoutEffect } from 'react';
import { useStoredDraft } from '../use-comment-draft';

const receipts = new EventTarget();

/** A resumed form may already be displaying the generation its earlier request just submitted. */
export function useProposalDraft(chapter: string, memberId: string) {
  const key = 'proposal:' + chapter + ':' + memberId;
  const [draft, write, clear] = useStoredDraft(
    key,
    proposalDraftSchema,
    undefined,
    'sessionStorage',
  );
  useLayoutEffect(() => {
    const received = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') clear(event.detail);
    };
    receipts.addEventListener(key, received);
    return () => {
      receipts.removeEventListener(key, received);
    };
  }, [key, clear]);
  const confirm = (id: string) => {
    clear(id);
    receipts.dispatchEvent(new CustomEvent(key, { detail: id }));
  };
  return [draft, write, confirm] as const;
}
