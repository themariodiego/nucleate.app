import {
  budgetFractionDigits,
  displayBudget,
  parseBudget,
  newProposalSchema,
  proposalDraftSchema,
  proposalLimits,
} from '@nucleate/shared';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useState, type ChangeEvent, type SubmitEvent } from 'react';
import { ask, memberChanged, proposalCurrencyChanged, refusalOf } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import { titleLink } from '../ui/title-link';
import { ProposalMemberChanged, ProposalSignIn } from './proposal-sign-in';
import { useStoredDraft } from '../use-comment-draft';

const words = text.proposals;
const empty = { title: '', goal: '', audience: '', roughDate: '', needs: '', budget: '' };
type FieldName = keyof typeof empty;

export function ProposalForm({
  currency,
  memberId,
  reloadCurrency,
}: {
  currency: string;
  memberId: string;
  reloadCurrency: () => void;
}) {
  const { chapter } = useMe();
  const router = useRouter();
  const navigate = useNavigate();
  const [saved, write, clear] = useStoredDraft(
    'proposal:' + chapter.slug + ':' + memberId,
    proposalDraftSchema,
    undefined,
    'sessionStorage',
  );
  const draft = saved ?? { ...empty, currency };
  const changedCurrency = draft.currency !== currency;
  const budgetMinor = changedCurrency ? undefined : parseBudget(draft.budget, currency);
  const [invalid, setInvalid] = useState<FieldName[]>([]);
  const [error, setError] = useState<'signed-out' | 'member-changed' | 'failed'>();
  const [recoverFocus, setRecoverFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState('');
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
      setError(undefined);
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
    if (busy) return;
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
    setBusy(true);
    setError(undefined);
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
      clear(id);
      if (!form.isConnected) return;
      if (
        router.history.location.state.more ||
        !(form.contains(document.activeElement) || document.activeElement === document.body)
      ) {
        setSubmitted(id);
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
      if (!form.isConnected) return;
      setRecoverFocus(
        form.contains(document.activeElement) || document.activeElement === document.body,
      );
      const refusal = refusalOf(reason);
      if (refusal === 'signed-out') setError('signed-out');
      else if (memberChanged(reason) || refusal === 'not-found' || refusal === 'not-allowed')
        setError('member-changed');
      else if (currencyChanged) reloadCurrency();
      else setError('failed');
    } finally {
      setBusy(false);
    }
  }
  if (error === 'signed-out') return <ProposalSignIn item="new" editing focus={recoverFocus} />;
  if (error === 'member-changed') return <ProposalMemberChanged focus={recoverFocus} />;
  if (submitted)
    return (
      <div className="grid gap-8">
        <p role="status">{words.submitted}</p>
        <Link
          className={titleLink}
          state={{ pressed: 'ifUnclaimed' }}
          to="/$chapter/events/proposals/$id"
          params={{ chapter: chapter.slug, id: submitted }}
        >
          {words.open}
        </Link>
      </div>
    );
  return (
    <form className="grid grid-cols-1 gap-16" onSubmit={(event) => void submit(event)} noValidate>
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
        <Button type="submit" loading={busy}>
          {words.submit}
        </Button>
      </div>
    </form>
  );
}
