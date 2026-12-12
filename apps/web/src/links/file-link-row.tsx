import { fileLinkLimits, isSafeFileLink, type FileLink } from '@nucleate/shared/file-links';
import { ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState, type SubmitEvent } from 'react';
import { fileLinkWords as words } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { oncePerGesture } from '../ui/keyboard';
import { titleLink } from '../ui/title-link';
import { titleErrorOf } from './file-links-validation';
import { LinkKindBadge } from './link-icon';

/** One attached file link row with its kind icon, new-tab anchor, inline title editor and remove control. */
export function FileLinkRow({
  link,
  editing,
  removing,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onRemove,
  editButtonRef,
}: {
  link: FileLink;
  editing: boolean;
  removing: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: (nextTitle: string) => Promise<boolean>;
  onRemove: (pressed: HTMLElement) => void;
  editButtonRef: (node: HTMLButtonElement | null) => void;
}) {
  const [titleValue, setTitleValue] = useState(link.title);
  const [error, setError] = useState<string>();
  const [errorCount, setErrorCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const safeHref = isSafeFileLink(link.url) ? link.url : undefined;

  const submitEdit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const problem = titleErrorOf(titleValue);
    if (problem) {
      setError(problem);
      setErrorCount((n) => n + 1);
      inputRef.current?.focus();
      return;
    }
    const clean = titleValue.trim().replace(/\s+/g, ' ');
    setSaving(true);
    try {
      const ok = await onSaveEdit(clean);
      if (ok) onCancelEdit();
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <li className="grid grid-cols-1 gap-12 py-12 first:pt-0 last:pb-0">
        <form
          noValidate
          onSubmit={(e) => void submitEdit(e)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onCancelEdit();
            }
          }}
          className="grid w-full max-w-form grid-cols-1 gap-12"
        >
          <LinkKindBadge kind={link.kind} />
          <Field
            ref={(node) => {
              inputRef.current = node;
            }}
            autoFocus
            label={words.titleLabel}
            value={titleValue}
            maxLength={fileLinkLimits.title}
            error={error}
            errorNumber={errorCount}
            onChange={(e) => {
              setTitleValue(e.target.value);
              if (error && !titleErrorOf(e.target.value)) setError(undefined);
            }}
          />
          <div className="flex flex-wrap gap-8">
            <Button type="submit" variant="secondary" dense loading={saving}>
              {words.saveTitle}
            </Button>
            <Button type="button" variant="quiet" dense onClick={onCancelEdit}>
              {words.cancel}
            </Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="grid grid-cols-1 gap-12 py-12 first:pt-0 last:pb-0">
      <div
        data-testid="link-row-summary"
        className="grid w-fit max-w-form grid-cols-1 justify-items-start gap-8"
      >
        <LinkKindBadge kind={link.kind} />
        {safeHref ? (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex max-w-full items-center gap-8 ${titleLink}`}
          >
            <span className="wrap-anywhere">{link.title}</span>
            <ExternalLink
              aria-hidden
              className="size-16 shrink-0 text-ink-soft"
              strokeWidth={1.5}
              nonScalingStroke
            />
            <span className="sr-only">{` (${words.opensInNewTab})`}</span>
          </a>
        ) : (
          <span className="text-body wrap-anywhere">{link.title}</span>
        )}
        {link.addedBy?.name && (
          <p className="text-caption text-ink-soft">{words.addedBy(link.addedBy.name)}</p>
        )}
      </div>
      {link.canEdit && (
        <div className="flex flex-wrap gap-8">
          <Button
            ref={editButtonRef}
            variant="secondary"
            dense
            aria-label={words.editFor(link.title)}
            onClick={() => {
              setTitleValue(link.title);
              setError(undefined);
              onStartEdit();
            }}
          >
            <Icon icon={Pencil} />
            {words.editTitle}
          </Button>
          <Button
            variant="quiet"
            dense
            aria-label={words.removeFor(link.title)}
            loading={removing}
            {...oncePerGesture(onRemove)}
          >
            <Icon icon={Trash2} />
            {words.remove}
          </Button>
        </div>
      )}
    </li>
  );
}
