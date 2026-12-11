import {
  isOpportunityOpen,
  newOpportunitySchema,
  opportunityDraftSchema,
  opportunityLimits,
  type NewOpportunity,
  type OpportunityDraft,
} from '@nucleate/shared/opportunities';
import { useEffect, useRef, useState } from 'react';
import { opportunityWords } from '../text';
import { Button } from '../ui/button';
import { Field, sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { PillChoice } from '../ui/pill-choice';
import { Sheet } from '../ui/sheet';
import { useStoredDraft } from '../use-comment-draft';

const words = opportunityWords.form;
type At = 'title' | 'link' | 'closingDate';
type Wrong = Partial<Record<At, string>> & { count: number };

const blank: OpportunityDraft = {
  submissionId: '',
  title: '',
  kind: 'job',
  link: '',
  closingDate: '',
};

/**
 * Sheet for posting a new opportunity. Keeps what was typed in browser storage for this member
 * and chapter so reloads never lose a draft. Sets `data-sheet-start` on the Title field so
 * tab-return and open start there, and puts Cancel last per DESIGN.md.
 */
export function OpportunitySheet({
  chapter,
  memberId,
  today,
  open,
  posting,
  onClose,
  onPost,
}: {
  chapter: string;
  memberId: string;
  today: string;
  open: boolean;
  posting: boolean;
  onClose: () => void;
  onPost: (item: NewOpportunity, clearDraft: (id: string) => void) => void;
}) {
  const [draft, keep, clearSent] = useStoredDraft<OpportunityDraft>(
    `opportunity:${chapter}:${memberId}`,
    opportunityDraftSchema,
  );
  const [wrong, setWrong] = useState<Wrong>();
  const fields = {
    title: useRef<HTMLTextAreaElement>(null),
    link: useRef<HTMLInputElement>(null),
    closingDate: useRef<HTMLInputElement>(null),
  };
  useEffect(() => {
    if (open) fields.title.current?.focus();
  }, [open]);

  const said = draft ?? blank;
  const say = (more: Partial<OpportunityDraft>) => {
    keep({ ...said, submissionId: said.submissionId || crypto.randomUUID(), ...more });
    setWrong(undefined);
  };

  function submit() {
    if (posting) return;
    const count = (wrong?.count ?? 0) + 1;
    const id = said.submissionId || crypto.randomUUID();
    keep({ ...said, submissionId: id });
    const parsed = newOpportunitySchema.safeParse({
      id,
      title: said.title,
      kind: said.kind,
      link: said.link,
      closingDate: said.closingDate,
    });
    if (!parsed.success) {
      const bad = new Set(parsed.error.issues.map(({ path }) => path[0]));
      const shown: Wrong = {
        count,
        ...(bad.has('title') && { title: words.nameMissing }),
        ...(bad.has('link') && { link: words.linkWrong }),
        ...(bad.has('closingDate') && { closingDate: words.closingMissing }),
      };
      setWrong(shown);
      fields[shown.title ? 'title' : shown.link ? 'link' : 'closingDate'].current?.focus();
      return;
    }
    if (!isOpportunityOpen(parsed.data.closingDate, today)) {
      setWrong({ count, closingDate: words.closingPast });
      fields.closingDate.current?.focus();
      return;
    }
    restOfGestureGoesNowhere();
    setWrong(undefined);
    onPost(parsed.data, clearSent);
  }

  return (
    <Sheet
      label={words.title}
      open={open}
      onClose={() => {
        restOfGestureGoesNowhere();
        setWrong(undefined);
        onClose();
      }}
    >
      <form
        noValidate
        className="grid grid-cols-1 gap-16"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="grid grid-cols-1 gap-8">
          <h2 className="text-title-sm">{words.title}</h2>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <TextArea
          ref={fields.title}
          data-sheet-start
          name="title"
          label={words.name}
          lines={1}
          value={said.title}
          error={wrong?.title}
          errorNumber={wrong?.count}
          hint={words.nameHint(opportunityLimits.title)}
          maxLength={opportunityLimits.title}
          steady
          autoComplete="off"
          onKeyDown={sendOnEnter}
          onChange={(event) => {
            say({ title: event.target.value });
          }}
        />
        <PillChoice
          name="kind"
          label={words.kind}
          value={said.kind}
          options={words.kinds}
          even
          onChange={(kind) => {
            say({ kind });
          }}
        />
        <Field
          ref={fields.link}
          name="link"
          type="url"
          label={words.link}
          value={said.link}
          error={wrong?.link}
          errorNumber={wrong?.count}
          hint={words.linkHint}
          maxLength={opportunityLimits.link}
          steady
          autoComplete="off"
          onChange={(event) => {
            say({ link: event.target.value });
          }}
        />
        <Field
          ref={fields.closingDate}
          name="closingDate"
          type="date"
          min={today}
          label={words.closingDate}
          value={said.closingDate}
          error={wrong?.closingDate}
          errorNumber={wrong?.count}
          hint={words.closingHint}
          steady
          onChange={(event) => {
            say({ closingDate: event.target.value });
          }}
        />
        {/* The action that changes nothing stands last at the bottom of a sheet (DESIGN.md). */}
        <div className="grid grid-cols-1 gap-12 pt-8">
          <Button type="submit" loading={posting} {...oncePerGesture()}>
            {words.submit}
          </Button>
          <Button
            variant="secondary"
            {...oncePerGesture(() => {
              restOfGestureGoesNowhere();
              keep(undefined);
              setWrong(undefined);
              onClose();
            })}
          >
            {words.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
