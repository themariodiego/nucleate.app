import { can, taskLimits, type TaskSize } from '@nucleate/shared';
import type { ActionItemToTask, OneOnOne, OneOnOneActionItem } from '@nucleate/shared/one-on-ones';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { useMe } from '../shell/chapter';
import { oneOnOneWords as words } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field, sendOnEnter, TextArea } from '../ui/field';
import { Sheet } from '../ui/sheet';

const UNASSIGNED = '__unassigned__';

function focusInvalid(control: HTMLElement | null) {
  control?.focus();
  control?.scrollIntoView({ block: 'nearest' });
}

export function OneOnOneTaskSheet({
  item,
  oneOnOne,
  onClose,
  onSubmit,
}: {
  item: OneOnOneActionItem | null;
  oneOnOne: OneOnOne;
  onClose: () => void;
  onSubmit: (item: OneOnOneActionItem, asked: ActionItemToTask) => Promise<boolean>;
}) {
  const { member } = useMe();
  const mayPublish = can(member, 'publish-tasks');
  const mayAssign = can(member, 'assign-tasks');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [done, setDone] = useState('');
  const [size, setSize] = useState<TaskSize>('medium');
  const [due, setDue] = useState('');
  const [assignee, setAssignee] = useState<string>(UNASSIGNED);
  const [error, setError] = useState<{ field: 'title' | 'why' | 'done'; message: string } | null>(
    null,
  );
  const [tries, setTries] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const prevItemId = useRef<string | null>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const whyRef = useRef<HTMLTextAreaElement>(null);
  const doneRef = useRef<HTMLTextAreaElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const nextId = item?.id ?? null;
    if (nextId !== prevItemId.current && item) {
      setRequestId(crypto.randomUUID());
      setTitle(item.text);
      setWhy('');
      setDone('');
      setSize('medium');
      setDue('');
      setAssignee(mayAssign ? oneOnOne.member.id : UNASSIGNED);
      setError(null);
      setTries(0);
      const resetScroll = () => {
        if (fieldsRef.current) fieldsRef.current.scrollTop = 0;
        const dialog = fieldsRef.current?.closest('dialog');
        if (dialog) dialog.scrollTop = 0;
      };
      resetScroll();
      cancelRef.current?.focus({ preventScroll: true });
      requestAnimationFrame(resetScroll);
    }
    prevItemId.current = nextId;
  }, [item, mayAssign, oneOnOne.member.id]);

  const assigneeOptions: Record<string, string> = {
    [UNASSIGNED]: words.taskUnassigned,
    [oneOnOne.member.id]: oneOnOne.member.name,
    [oneOnOne.lead.id]: oneOnOne.lead.name,
  };

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (submitting || submittingRef.current || !item) return;
    const trimmedTitle = title.trim();
    const trimmedWhy = why.trim();
    const trimmedDone = done.trim();
    if (!trimmedTitle) {
      setTries((n) => n + 1);
      setError({ field: 'title', message: words.taskTitleMissing });
      focusInvalid(titleRef.current);
      return;
    }
    if (mayPublish && !trimmedWhy) {
      setTries((n) => n + 1);
      setError({ field: 'why', message: words.taskWhyMissing });
      focusInvalid(whyRef.current);
      return;
    }
    if (mayPublish && !trimmedDone) {
      setTries((n) => n + 1);
      setError({ field: 'done', message: words.taskDoneMissing });
      focusInvalid(doneRef.current);
      return;
    }
    setError(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(item, {
        requestId,
        title: trimmedTitle,
        why: trimmedWhy,
        done: trimmedDone,
        size,
        due: due || null,
        assigneeId: mayAssign && assignee !== UNASSIGNED ? assignee : null,
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Sheet label={words.taskSheetTitle} open={item !== null} onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="flex max-h-sheet flex-col gap-16"
      >
        <h2 className="shrink-0 text-title-sm">{words.taskSheetTitle}</h2>
        <div
          ref={fieldsRef}
          className="-mx-4 flex min-h-0 flex-1 flex-col gap-16 overflow-y-auto px-4 py-4"
        >
          <TextArea
            ref={titleRef}
            lines={1}
            autoComplete="off"
            onKeyDown={sendOnEnter}
            label={words.taskTitleLabel}
            value={title}
            maxLength={taskLimits.title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error?.field === 'title') setError(null);
            }}
            error={error?.field === 'title' ? error.message : undefined}
            errorNumber={tries}
          />
          <TextArea
            ref={whyRef}
            label={words.taskWhyLabel}
            hint={mayPublish ? words.taskWhyHint : undefined}
            value={why}
            maxLength={taskLimits.text}
            onChange={(event) => {
              setWhy(event.target.value);
              if (error?.field === 'why') setError(null);
            }}
            error={error?.field === 'why' ? error.message : undefined}
            errorNumber={tries}
          />
          <TextArea
            ref={doneRef}
            label={words.taskDoneLabel}
            hint={mayPublish ? words.taskDoneHint : undefined}
            value={done}
            maxLength={taskLimits.text}
            onChange={(event) => {
              setDone(event.target.value);
              if (error?.field === 'done') setError(null);
            }}
            error={error?.field === 'done' ? error.message : undefined}
            errorNumber={tries}
          />
          <Choice
            label={words.taskSizeLabel}
            name="size"
            value={size}
            options={words.sizeLabels}
            onChange={setSize}
          />
          <Field
            label={words.taskDueLabel}
            hint={words.taskDueHint}
            type="date"
            value={due}
            onChange={(event) => {
              setDue(event.target.value);
            }}
          />
          {mayAssign && (
            <Choice
              label={words.taskAssignLabel}
              name="assignee"
              value={assignee}
              options={assigneeOptions}
              onChange={setAssignee}
            />
          )}
        </div>
        <div className="grid shrink-0 grid-cols-1 gap-12">
          <Button type="submit" loading={submitting}>
            {mayPublish ? words.taskCreate : words.taskSuggest}
          </Button>
          <Button
            ref={cancelRef}
            data-sheet-start
            type="button"
            variant="secondary"
            onClick={onClose}
          >
            {words.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
