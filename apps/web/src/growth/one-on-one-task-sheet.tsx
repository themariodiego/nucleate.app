import { can, taskLimits, type TaskSize } from '@nucleate/shared';
import type { ActionItemToTask, OneOnOne, OneOnOneActionItem } from '@nucleate/shared/one-on-ones';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { useMe } from '../shell/chapter';
import { oneOnOneWords as words } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field, TextArea } from '../ui/field';
import { Sheet } from '../ui/sheet';

const UNASSIGNED = '__unassigned__';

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
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const prevItemId = useRef<string | null>(null);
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
      cancelRef.current?.focus();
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
      setError({ field: 'title', message: words.taskTitleMissing });
      return;
    }
    if (mayPublish && !trimmedWhy) {
      setError({ field: 'why', message: words.taskWhyMissing });
      return;
    }
    if (mayPublish && !trimmedDone) {
      setError({ field: 'done', message: words.taskDoneMissing });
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
      <form onSubmit={(event) => void handleSubmit(event)} className="grid grid-cols-1 gap-16">
        <h2 className="text-title-sm">{words.taskSheetTitle}</h2>
        <Field
          label={words.taskTitleLabel}
          value={title}
          maxLength={taskLimits.title}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
          error={error?.field === 'title' ? error.message : undefined}
        />
        <TextArea
          label={words.taskWhyLabel}
          hint={mayPublish ? words.taskWhyHint : undefined}
          value={why}
          maxLength={taskLimits.text}
          onChange={(event) => {
            setWhy(event.target.value);
          }}
          error={error?.field === 'why' ? error.message : undefined}
        />
        <TextArea
          label={words.taskDoneLabel}
          hint={mayPublish ? words.taskDoneHint : undefined}
          value={done}
          maxLength={taskLimits.text}
          onChange={(event) => {
            setDone(event.target.value);
          }}
          error={error?.field === 'done' ? error.message : undefined}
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
        <div className="grid grid-cols-1 gap-12">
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
