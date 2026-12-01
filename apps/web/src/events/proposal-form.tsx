import {
  minorAmount,
  newProposalSchema,
  proposalDraftSchema,
  proposalLimits,
} from '@nucleate/shared';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useState, type ChangeEvent, type SubmitEvent } from 'react';
import { ask, memberChanged } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field, TextArea } from '../ui/field';
import { titleLink } from '../ui/title-link';
import { useStoredDraft } from '../use-comment-draft';

const words = text.proposals;
const empty = { title: '', goal: '', audience: '', roughDate: '', needs: '', budget: '' };
type FieldName = keyof typeof empty;

export function ProposalForm({ currency, refresh }: { currency: string; refresh: () => void }) {
  const { chapter, member } = useMe();
  const router = useRouter();
  const navigate = useNavigate();
  const [saved, write, clear] = useStoredDraft(
    'proposal:' + chapter.slug + ':' + member.id,
    proposalDraftSchema,
    undefined,
    'sessionStorage',
  );
  const draft = saved ?? { ...empty, currency };
  const changedCurrency = draft.currency !== currency;
  const [invalid, setInvalid] = useState<FieldName[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const field = (name: FieldName) => ({
    name,
    label: name === 'budget' ? words.budget(currency) : words[name],
    required: true,
    readOnly: busy,
    value: name === 'budget' && changedCurrency ? '' : draft[name],
    error: invalid.includes(name) ? words.required[name] : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setError('');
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
    const budgetMinor = changedCurrency ? undefined : minorAmount(draft.budget, currency);
    const wrong = (Object.keys(empty) as FieldName[]).filter((f) =>
      f === 'budget'
        ? budgetMinor === undefined
        : !newProposalSchema.shape[f].safeParse(draft[f]).success,
    );
    setInvalid(wrong);
    if (wrong.length || !saved || budgetMinor === undefined) {
      const first = form.elements.namedItem(wrong[0] ?? 'title');
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    const { submissionId: id, title, goal, audience, roughDate, needs } = saved;
    setBusy(true);
    setError('');
    try {
      await ask(`/api/c/${chapter.slug}/proposals`, 'POST', {
        id,
        expectedMember: member.id,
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
      setError(memberChanged(reason) ? words.memberChanged : words.saveFailed);
      refresh();
    } finally {
      setBusy(false);
    }
  }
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
      <Field {...field('title')} maxLength={proposalLimits.title} />
      <TextArea {...field('goal')} lines={1} maxLength={proposalLimits.goal} />
      <Field {...field('audience')} maxLength={proposalLimits.audience} />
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
          {error}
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
