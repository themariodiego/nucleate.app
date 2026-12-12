import { can } from '@nucleate/shared';
import {
  classifyFileLink,
  defaultFileLinkTitle,
  fileLinkLimits,
  isSafeFileLink,
  type FileLink,
  type FileLinks,
  type FileLinkTargetKind,
} from '@nucleate/shared/file-links';
import { Plus } from 'lucide-react';
import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from 'react';
import { useMe } from '../shell/chapter';
import { fileLinkWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { FileLinkRow } from './file-link-row';
import { fileLinksApi, useFileLinkChange } from './file-links-api';
import { titleErrorOf, urlErrorOf } from './file-links-validation';
import { LinkKindBadge } from './link-icon';

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-12">
      {waitingLine(words.about, 'text-body-sm')}
      {waitingLine(words.empty, 'text-body-sm')}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

/**
 * Reusable card mounted on tasks, playbooks and events (story 11.6; R5) so members can attach
 * external files by link with Google Docs/Sheets/Slides/Drive icons and editable titles.
 * Links always open in a new tab with `rel="noopener noreferrer"` and never request Drive access.
 */
export function FileLinksCard({
  targetKind,
  targetId,
}: {
  targetKind: FileLinkTargetKind;
  targetId: string;
}) {
  const { chapter, member } = useMe();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const editButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  const listRef = useRef<HTMLUListElement>(null);
  const focusAfterRemove = useRef<number | null>(null);

  const read = useCallback(
    (slug: string, memberId: string) => fileLinksApi.read(slug, memberId, targetKind, targetId),
    [targetKind, targetId],
  );
  const loaded = useMemberRows(chapter.slug, member.id, read);
  const mutate = useFileLinkChange(loaded);
  const data = loaded.state === 'ready' ? loaded.data : undefined;

  const [adding, setAdding] = useState(false);
  const [draftClientId, setDraftClientId] = useState(() => crypto.randomUUID());
  const [urlValue, setUrlValue] = useState('');
  const [titleValue, setTitleValue] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [urlError, setUrlError] = useState<string>();
  const [titleError, setTitleError] = useState<string>();
  const [errorCount, setErrorCount] = useState(0);
  const [attaching, setAttaching] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removingIds, setRemovingIds] = useState<ReadonlySet<string>>(() => new Set());

  const linkCount = data?.links.length ?? 0;

  useLayoutEffect(() => {
    const removedAt = focusAfterRemove.current;
    if (removedAt === null) return;
    focusAfterRemove.current = null;
    if (document.activeElement !== document.body) return;
    const focusables = listRef.current?.querySelectorAll<HTMLElement>('li a, li button');
    if (focusables && focusables.length > 0) {
      focusables[Math.min(removedAt, focusables.length - 1)]?.focus();
    } else if (addButtonRef.current) {
      addButtonRef.current.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [linkCount]);

  const openAdd = () => {
    setEditingId(null);
    setAdding(true);
    setUrlError(undefined);
    setTitleError(undefined);
    requestAnimationFrame(() => {
      urlInputRef.current?.focus();
    });
  };

  const closeAdd = (returnFocus = true) => {
    setAdding(false);
    setUrlValue('');
    setTitleValue('');
    setTitleTouched(false);
    setUrlError(undefined);
    setTitleError(undefined);
    setDraftClientId(crypto.randomUUID());
    if (returnFocus) {
      requestAnimationFrame(() => {
        addButtonRef.current?.focus();
      });
    }
  };

  const onUrlChange = (nextUrl: string) => {
    setUrlValue(nextUrl);
    if (urlError && isSafeFileLink(nextUrl)) setUrlError(undefined);
    if (!titleTouched) {
      const suggested = defaultFileLinkTitle(nextUrl);
      setTitleValue(suggested);
      if (suggested && titleError) setTitleError(undefined);
    }
  };

  const onTitleChange = (nextTitle: string) => {
    setTitleValue(nextTitle);
    setTitleTouched(nextTitle.trim().length > 0);
    if (titleError && !titleErrorOf(nextTitle)) setTitleError(undefined);
  };

  const handleAttach = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (attaching) return;
    const trimmedUrl = urlValue.trim();
    const badUrl = urlErrorOf(trimmedUrl);
    const badTitle = titleErrorOf(titleValue);
    if (badUrl || badTitle) {
      setUrlError(badUrl);
      setTitleError(badTitle);
      setErrorCount((n) => n + 1);
      if (badUrl) urlInputRef.current?.focus();
      return;
    }
    const cleanTitle = titleValue.trim().replace(/\s+/g, ' ');
    const clientId = draftClientId;
    const nowIso = new Date().toISOString();
    const kind = classifyFileLink(trimmedUrl);
    setAttaching(true);
    try {
      const ok = await mutate({
        send: () =>
          fileLinksApi.attach(chapter.slug, member.id, targetKind, targetId, {
            clientId,
            url: trimmedUrl,
            title: cleanTitle,
          }),
        done: words.added,
        optimistic: (current: FileLinks) => ({
          ...current,
          links: [
            ...current.links,
            {
              id: `pending-${clientId}`,
              targetKind,
              targetId,
              url: trimmedUrl,
              title: cleanTitle,
              kind,
              addedBy: { id: member.id, name: member.name },
              canEdit: true,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          ],
        }),
      });
      if (ok) closeAdd(true);
    } finally {
      setAttaching(false);
    }
  };

  const handleRename = (link: FileLink, nextTitle: string) =>
    mutate({
      send: () => fileLinksApi.rename(chapter.slug, member.id, link.id, { title: nextTitle }),
      done: words.renamed,
      optimistic: (current: FileLinks) => ({
        ...current,
        links: current.links.map((one) =>
          one.id === link.id ? { ...one, title: nextTitle } : one,
        ),
      }),
    });

  const handleRemove = async (link: FileLink, index: number) => {
    if (removingIds.has(link.id)) return;
    focusAfterRemove.current = index;
    setRemovingIds((prev) => new Set(prev).add(link.id));
    try {
      await mutate({
        send: () => fileLinksApi.remove(chapter.slug, member.id, link.id),
        done: words.removed,
        optimistic: (current: FileLinks) => ({
          ...current,
          links: current.links.filter((one) => one.id !== link.id),
        }),
      });
    } finally {
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(link.id);
        return next;
      });
    }
  };

  const previewKind = isSafeFileLink(urlValue) ? classifyFileLink(urlValue) : null;
  const mayAttach = can(member, 'attach-file-links');

  return (
    <Card
      role="region"
      aria-labelledby={headingId}
      aria-busy={loaded.state === 'loading' || undefined}
      className="grid grid-cols-1 gap-16"
    >
      <div className="grid grid-cols-1 gap-4">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="text-title-sm">
          {words.title}
        </h2>
        <p className="text-body-sm text-ink-soft">{words.about}</p>
      </div>

      <VerifiedPanel key={member.id} ticket={loaded.guard.ticket} data={data} fallback={null}>
        {(linksData) => (
          <div className="grid grid-cols-1 gap-16">
            {linksData.links.length === 0 ? (
              <p className="text-body-sm text-ink-soft">{words.empty}</p>
            ) : (
              <ul
                ref={listRef}
                aria-label={words.listLabel}
                className="grid grid-cols-1 divide-y divide-line"
              >
                {linksData.links.map((link, index) => (
                  <FileLinkRow
                    key={link.id}
                    link={link}
                    editing={editingId === link.id}
                    removing={removingIds.has(link.id)}
                    onStartEdit={() => {
                      setAdding(false);
                      setEditingId(link.id);
                    }}
                    onCancelEdit={() => {
                      setEditingId(null);
                      requestAnimationFrame(() => {
                        editButtonsRef.current.get(link.id)?.focus();
                      });
                    }}
                    onSaveEdit={(nextTitle) => handleRename(link, nextTitle)}
                    onRemove={() => void handleRemove(link, index)}
                    editButtonRef={(node) => {
                      if (node) editButtonsRef.current.set(link.id, node);
                      else editButtonsRef.current.delete(link.id);
                    }}
                  />
                ))}
              </ul>
            )}

            {mayAttach &&
              (adding ? (
                <form
                  noValidate
                  onSubmit={(e) => void handleAttach(e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      closeAdd(true);
                    }
                  }}
                  className="grid w-full max-w-form grid-cols-1 gap-16 border-t border-line pt-16"
                >
                  <Field
                    ref={urlInputRef}
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    label={words.urlLabel}
                    hint={words.urlHint}
                    value={urlValue}
                    maxLength={fileLinkLimits.url}
                    error={urlError}
                    errorNumber={errorCount}
                    onChange={(e) => {
                      onUrlChange(e.target.value);
                    }}
                  />
                  {previewKind && (
                    <div data-testid="link-kind-preview" className="w-fit max-w-form">
                      <LinkKindBadge kind={previewKind} />
                    </div>
                  )}
                  <Field
                    type="text"
                    label={words.titleLabel}
                    hint={words.titleHint}
                    value={titleValue}
                    maxLength={fileLinkLimits.title}
                    error={titleError}
                    errorNumber={errorCount}
                    onChange={(e) => {
                      onTitleChange(e.target.value);
                    }}
                  />
                  <div className="flex flex-wrap gap-8">
                    <Button type="submit" dense loading={attaching}>
                      {words.attach}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      dense
                      onClick={() => {
                        closeAdd(true);
                      }}
                    >
                      {words.cancel}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="w-fit">
                  <Button ref={addButtonRef} variant="secondary" dense onClick={openAdd}>
                    <Icon icon={Plus} />
                    {words.add}
                  </Button>
                </div>
              ))}
          </div>
        )}
      </VerifiedPanel>

      {loaded.state === 'loading' && waiting}
      {loaded.state === 'refused' && (
        <NotLoaded says={words.failed} retry={loaded.retry} returnFocus={headingRef} />
      )}
    </Card>
  );
}
