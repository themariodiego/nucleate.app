import {
  budgetFractionDigits,
  displayBudget,
  parseBudget,
  newProposalSchema,
  currencyWithoutHome,
  proposalLimits,
} from '@nucleate/shared';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type ChangeEvent, type SubmitEvent } from 'react';
import { ask, conflictOf, memberChanged, refusalOf } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import { titleLink } from '../ui/title-link';
import { ProposalMemberChanged, ProposalSignIn } from './proposal-sign-in';
import { ProposalIndex, useProposalList } from './proposal-index';
import { positionIn, resumePosition, type ProposalFocus } from './proposal-focus';
import { useProposalDraft } from './use-proposal-draft';

const words = text.proposals;
const empty = { title: '', goal: '', audience: '', roughDate: '', needs: '', budget: '' };
type FieldName = keyof typeof empty;
interface Failure {
  id: string;
  kind: 'signed-out' | 'member-changed' | 'failed';
}

/** A proposal was refused because its estimate used the chapter’s previous currency. */
async function proposalCurrencyChanged(error: unknown) {
  const response = conflictOf(error);
  if (!response) return false;
  const problem: unknown = await response.json().catch(() => undefined);
  return (
    typeof problem === 'object' &&
    problem !== null &&
    'refused' in problem &&
    problem.refused === 'currency-changed'
  );
}

export function ProposalForm() {
  const { chapter, member } = useMe();
  const memberId = member.id;
  const router = useRouter();
  const navigate = useNavigate();
  const [saved, write, confirm] = useProposalDraft(chapter.slug, memberId);
  const formRef = useRef<HTMLFormElement>(null);
  const position = useRef<{ draftId: string | undefined; field: ProposalFocus } | undefined>(
    undefined,
  );
  const focusBudgetFor = useRef<string | undefined>(undefined);
  const activeWrite = useRef<{ id: string; edited: boolean; confirmed: boolean } | undefined>(
    undefined,
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const error = failure?.id === saved?.submissionId ? failure?.kind : undefined;
  const visit = useProposalList(() => {
    if (formRef.current) {
      const field = positionIn(formRef.current);
      position.current = field ? { draftId: saved?.submissionId, field } : undefined;
    }
    // The verified owner may edit again while an older submission is in transit.
    setBusy(false);
    setFailure((old) => (old?.kind === 'failed' ? old : undefined));
  });
  const { state, guard } = visit;
  const currency =
    state.kind === 'ready' ? state.data.currency : (saved?.currency ?? currencyWithoutHome);
  useLayoutEffect(() => {
    if (state.kind !== 'ready') return;
    const remembered = position.current;
    const write = activeWrite.current;
    let next: ProposalFocus | undefined;
    if (focusBudgetFor.current && focusBudgetFor.current === saved?.submissionId)
      next = { name: 'budget' };
    else if (remembered?.draftId === saved?.submissionId) next = remembered?.field;
    // A confirmed draft is now empty. Restore its control without applying the old text selection.
    else if (remembered && !saved && write?.confirmed && write.id === remembered.draftId)
      next = { name: remembered.field.name };
    if (next) resumePosition(formRef.current, next);
    focusBudgetFor.current = undefined;
    position.current = undefined;
  }, [state, saved?.submissionId]);
  const draft = saved ?? { ...empty, currency };
  const changedCurrency = draft.currency !== currency;
  const budgetMinor = changedCurrency ? undefined : parseBudget(draft.budget, currency);
  const [invalid, setInvalid] = useState<FieldName[]>([]);
  const [recoverFocus, setRecoverFocus] = useState(false);
  const [listFocused, setListFocused] = useState(false);
  const [submitted, setSubmitted] = useState<{ id: string; title: string; keepEditing: boolean }>();
  const field = (name: FieldName) => ({
    name,
    label: name === 'budget' ? words.budget(currency) : words[name],
    required: true,
    readOnly: busy,
    value: name === 'budget' && changedCurrency ? '' : draft[name],
    error: !invalid.includes(name)
      ? undefined
      : name === 'budget' && draft.budget && !changedCurrency
        ? budgetMinor === 'maximum'
          ? words.budgetMaximum(displayBudget(proposalLimits.budgetMinor, currency))
          : words.budgetPrecision(currency, budgetFractionDigits(currency))
        : words.required[name],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (activeWrite.current) activeWrite.current.edited = true;
      setFailure(undefined);
      setInvalid(invalid.filter((f) => f !== name));
      write({
        ...draft,
        [name]: event.target.value,
        currency: name === 'budget' ? currency : draft.currency,
        submissionId: crypto.randomUUID(),
      });
    },
  });
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const ticket = guard.ticket();
    if (busy || !ticket) return;
    const form = event.currentTarget;
    const wrong = (Object.keys(empty) as FieldName[]).filter((f) =>
      f === 'budget'
        ? typeof budgetMinor !== 'number'
        : !newProposalSchema.shape[f].safeParse(draft[f]).success,
    );
    setInvalid(wrong);
    if (wrong.length || !saved || typeof budgetMinor !== 'number') {
      const first = form.elements.namedItem(wrong[0] ?? 'title');
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    const { submissionId: id, title, goal, audience, roughDate, needs } = saved;
    const attempt = { id, edited: false, confirmed: false };
    activeWrite.current = attempt;
    setBusy(true);
    setSubmitted(undefined);
    setFailure(undefined);
    try {
      await ask(`/api/c/${chapter.slug}/proposals`, 'POST', {
        id,
        expectedMember: memberId,
        title,
        goal,
        audience,
        roughDate,
        needs,
        budgetMinor,
        currency,
      });
      attempt.confirmed = true;
      confirm(id);
      if (!ticket.current() || !form.isConnected) {
        await ticket.resume(() => {
          if (activeWrite.current === attempt) setSubmitted({ id, title, keepEditing: true });
        });
        return;
      }
      if (activeWrite.current !== attempt) return;
      if (
        router.history.location.state.more ||
        !(form.contains(document.activeElement) || document.activeElement === document.body)
      ) {
        setSubmitted({ id, title, keepEditing: false });
        return;
      }
      await navigate({
        to: '/$chapter/events/proposals/$id',
        params: { chapter: chapter.slug, id },
        replace: true,
        state: { pressed: 'ifUnclaimed' },
      });
    } catch (reason) {
      const currencyChanged = await proposalCurrencyChanged(reason);
      await ticket.resume((sameVisit, fresh) => {
        if (activeWrite.current !== attempt || attempt.edited) return;
        const recover =
          form.contains(document.activeElement) || document.activeElement === document.body;
        setRecoverFocus(recover);
        setListFocused(document.activeElement?.matches('[data-proposal-list]') === true);
        const refusal = refusalOf(reason);
        if (currencyChanged) {
          const focusEstimate = sameVisit
            ? recover
            : position.current !== undefined || !!positionIn(formRef.current);
          focusBudgetFor.current = focusEstimate ? id : undefined;
          if (fresh.currency === currency) guard.check();
          else if (focusEstimate && formRef.current) {
            formRef.current.querySelector<HTMLInputElement>('[name="budget"]')?.focus();
            focusBudgetFor.current = undefined;
          }
        } else if (sameVisit && refusal === 'signed-out') setFailure({ id, kind: 'signed-out' });
        else if (
          sameVisit &&
          (memberChanged(reason) || refusal === 'not-found' || refusal === 'not-allowed')
        )
          setFailure({ id, kind: 'member-changed' });
        else setFailure({ id, kind: 'failed' });
      });
      ticket.report(reason);
    } finally {
      if (activeWrite.current === attempt) setBusy(false);
    }
  }
  function content() {
    if (error === 'signed-out') return <ProposalSignIn item="new" editing focus={recoverFocus} />;
    if (error === 'member-changed')
      return <ProposalMemberChanged focus={recoverFocus} listFocused={listFocused} />;
    const receipt = submitted && (
      <div className="grid gap-8">
        <p role="status" className="wrap-anywhere">
          {words.submitted} {submitted.title}
        </p>
        <Link
          className={titleLink}
          state={{ pressed: 'ifUnclaimed' }}
          to="/$chapter/events/proposals/$id"
          params={{ chapter: chapter.slug, id: submitted.id }}
        >
          {words.open}
        </Link>
      </div>
    );
    if (submitted && !submitted.keepEditing) return receipt;
    return (
      <form
        ref={formRef}
        className="grid grid-cols-1 gap-16"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <TextArea {...field('title')} lines={1} maxLength={proposalLimits.title} />
        <TextArea {...field('goal')} lines={1} maxLength={proposalLimits.goal} />
        <TextArea {...field('audience')} lines={1} maxLength={proposalLimits.audience} />
        <Field {...field('roughDate')} type="date" />
        <TextArea {...field('needs')} lines={1} maxLength={proposalLimits.needs} />
        <Field
          {...field('budget')}
          inputMode="decimal"
          maxLength={20}
          hint={changedCurrency ? words.currencyChanged(draft.budget, draft.currency) : undefined}
        />
        {error && (
          <p role="alert" className="text-body-sm text-red-ink">
            {words.saveFailed}
          </p>
        )}
        <div>
          <Button name="submitProposal" type="submit" loading={busy}>
            {words.submit}
          </Button>
        </div>
        {receipt}
      </form>
    );
  }
  return (
    <ProposalIndex mode="form" visit={visit}>
      {state.kind === 'ready' && content()}
    </ProposalIndex>
  );
}
