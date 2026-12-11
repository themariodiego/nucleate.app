import { dayWithYear, timeZoneOrDevice } from '@nucleate/shared';
import { recordLimits, type RecordEntry } from '@nucleate/shared/record';
import { useLayoutEffect, useRef, useState } from 'react';
import { growthWords as words } from '../text';
import { Button } from '../ui/button';
import { sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';

/**
 * One visible line of a member's contribution record, with inline rewriting in their own words
 * and hiding. Escape cancels an inline edit and returns focus to Edit; Save and Reset apply
 * optimistically so the updated line appears at once and rolls back on server failure.
 */
export function RecordEntryRow({
  entry,
  timeZone,
  pending,
  onSave,
  onReset,
  onHide,
}: {
  entry: RecordEntry;
  timeZone: string;
  pending: boolean;
  onSave: (key: string, text: string) => void;
  onReset: (key: string) => void;
  onHide: (key: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.text);
  const [error, setError] = useState<string | undefined>();
  const [errorNumber, setErrorNumber] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (editing) {
      inputRef.current?.focus();
    } else if (shouldRestoreFocus.current) {
      shouldRestoreFocus.current = false;
      editButtonRef.current?.focus();
    }
  }, [editing]);

  const date = dayWithYear(new Date(entry.at), timeZoneOrDevice(timeZone));

  const openEdit = () => {
    setDraft(entry.text);
    setError(undefined);
    setEditing(true);
  };

  const cancelEdit = () => {
    shouldRestoreFocus.current = true;
    setError(undefined);
    setEditing(false);
  };

  const submit = () => {
    const trimmed = draft.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      setError(words.rewriteMissing);
      setErrorNumber((n) => n + 1);
      inputRef.current?.focus();
      return;
    }
    if (trimmed.length > recordLimits.line) {
      setError(words.rewriteTooLong(recordLimits.line));
      setErrorNumber((n) => n + 1);
      inputRef.current?.focus();
      return;
    }
    shouldRestoreFocus.current = true;
    setEditing(false);
    onSave(entry.key, trimmed);
  };

  const reset = () => {
    shouldRestoreFocus.current = true;
    setEditing(false);
    onReset(entry.key);
  };

  if (editing) {
    return (
      <li className="py-16 first:pt-0 last:pb-0">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !pending) {
              event.preventDefault();
              cancelEdit();
            }
          }}
          className="grid grid-cols-1 gap-12"
        >
          <TextArea
            ref={inputRef}
            lines={1}
            label={words.rewriteLabel}
            hint={words.rewriteHint(recordLimits.line)}
            error={error}
            errorNumber={errorNumber}
            steady
            value={draft}
            onKeyDown={sendOnEnter}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              if (error) setError(undefined);
            }}
          />
          <div className="grid grid-cols-1 gap-8">
            <div className="flex flex-wrap items-center gap-8">
              <Button type="submit" variant="secondary" dense>
                {words.save}
              </Button>
              <Button type="button" variant="quiet" dense onClick={cancelEdit}>
                {words.cancel}
              </Button>
            </div>
            {entry.custom !== null && (
              <div className="-ml-16 grid justify-items-start sm:-ml-24 *:focus-visible:-outline-offset-2">
                <Button type="button" variant="quiet" dense {...oncePerGesture(reset)}>
                  {words.reset}
                </Button>
              </div>
            )}
          </div>
        </form>
      </li>
    );
  }

  return (
    <li
      aria-busy={pending || undefined}
      className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0"
    >
      <p className="text-body leading-reading wrap-anywhere">{entry.text}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <p className="text-body-sm text-ink-soft">
          {entry.custom !== null ? `${date} · ${words.edited}` : date}
        </p>
        <div className="-my-8 -mr-8 flex shrink-0 items-center gap-4 sm:-mr-16 *:focus-visible:-outline-offset-2">
          <Button
            ref={editButtonRef}
            data-record-edit={entry.key}
            variant="quiet"
            dense
            aria-disabled={pending || undefined}
            onClick={openEdit}
          >
            {words.edit}
          </Button>
          <Button
            data-record-hide={entry.key}
            variant="quiet"
            dense
            aria-disabled={pending || undefined}
            {...oncePerGesture(() => {
              onHide(entry.key);
            })}
          >
            {words.hide}
          </Button>
        </div>
      </div>
    </li>
  );
}

/** One hidden line under the collapsed disclosure, with a Show control to restore it. */
export function HiddenRow({
  entry,
  timeZone,
  pending,
  onShow,
}: {
  entry: RecordEntry;
  timeZone: string;
  pending: boolean;
  onShow: (key: string) => void;
}) {
  const date = dayWithYear(new Date(entry.at), timeZoneOrDevice(timeZone));
  return (
    <li
      aria-busy={pending || undefined}
      className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0"
    >
      <p className="text-body leading-reading wrap-anywhere text-ink-soft">{entry.text}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-16 gap-y-8">
        <p className="text-body-sm text-ink-soft">{date}</p>
        <Button
          data-record-show={entry.key}
          variant="secondary"
          dense
          aria-disabled={pending || undefined}
          {...oncePerGesture(() => {
            onShow(entry.key);
          })}
        >
          {words.show}
        </Button>
      </div>
    </li>
  );
}
