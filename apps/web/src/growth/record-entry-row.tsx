import { dayWithYear, timeZoneOrDevice } from '@nucleate/shared';
import { recordLimits, type RecordEntry } from '@nucleate/shared/record';
import { useEffect, useRef, useState } from 'react';
import { growthWords as words } from '../text';
import { Button } from '../ui/button';
import { sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';

/**
 * One visible line of a member's contribution record, with inline rewriting in their own words
 * and hiding. Escape cancels an inline edit and returns focus to Edit; Save validates and saves.
 */
export function RecordEntryRow({
  entry,
  timeZone,
  busy,
  onSave,
  onReset,
  onHide,
}: {
  entry: RecordEntry;
  timeZone: string;
  busy: boolean;
  onSave: (key: string, text: string) => Promise<boolean>;
  onReset: (key: string) => Promise<boolean>;
  onHide: (key: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.text);
  const [error, setError] = useState<string | undefined>();
  const [errorNumber, setErrorNumber] = useState(0);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocus = useRef(false);

  useEffect(() => {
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

  const submit = async () => {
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
    setSaving(true);
    const ok = await onSave(entry.key, trimmed);
    setSaving(false);
    if (ok) {
      shouldRestoreFocus.current = true;
      setEditing(false);
    }
  };

  const reset = async () => {
    setSaving(true);
    const ok = await onReset(entry.key);
    setSaving(false);
    if (ok) {
      shouldRestoreFocus.current = true;
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <li className="py-16 first:pt-0 last:pb-0">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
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
            disabled={saving}
            onKeyDown={sendOnEnter}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              if (error) setError(undefined);
            }}
          />
          <div className="flex flex-wrap items-center gap-8">
            <Button type="submit" variant="secondary" dense loading={saving}>
              {words.save}
            </Button>
            <Button type="button" variant="quiet" dense disabled={saving} onClick={cancelEdit}>
              {words.cancel}
            </Button>
            {entry.custom !== null && (
              <Button
                type="button"
                variant="quiet"
                dense
                disabled={saving}
                {...oncePerGesture(() => void reset())}
              >
                {words.reset}
              </Button>
            )}
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
      <p className="text-body leading-reading wrap-anywhere">{entry.text}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-16 gap-y-4">
        <p className="text-body-sm text-ink-soft">
          {entry.custom !== null ? `${date} · ${words.edited}` : date}
        </p>
        <div className="-my-8 -mr-16 flex shrink-0 items-center gap-4">
          <Button ref={editButtonRef} variant="quiet" dense disabled={busy} onClick={openEdit}>
            {words.edit}
          </Button>
          <Button
            variant="quiet"
            dense
            disabled={busy}
            {...oncePerGesture(() => void onHide(entry.key))}
          >
            {words.hide}
          </Button>
        </div>
      </div>
    </li>
  );
}
