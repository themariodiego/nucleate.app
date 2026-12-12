import { can } from '@nucleate/shared';
import {
  classifyFileLink,
  type FileLink,
  type FileLinks,
  type FileLinkTargetKind,
  type NewFileLink,
} from '@nucleate/shared/file-links';
import { Plus } from 'lucide-react';
import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
import { useMe } from '../shell/chapter';
import { fileLinkWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { keyboardToNeighbourOf } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { FileLinkAddForm } from './file-link-add-form';
import { FileLinkRow } from './file-link-row';
import { fileLinksApi, useFileLinkChange } from './file-links-api';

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
  const editButtonsRef = useRef(new Map<string, HTMLButtonElement>());

  const read = useCallback(
    (slug: string, memberId: string) => fileLinksApi.read(slug, memberId, targetKind, targetId),
    [targetKind, targetId],
  );
  const loaded = useMemberRows(chapter.slug, member.id, read, false);
  const mutate = useFileLinkChange(loaded);
  const data = loaded.state === 'ready' ? loaded.data : undefined;

  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removingIds, setRemovingIds] = useState<ReadonlySet<string>>(() => new Set());

  const closeAdd = () => {
    setAdding(false);
    requestAnimationFrame(() => {
      addButtonRef.current?.focus();
    });
  };

  const handleAttach = ({ clientId, url, title }: NewFileLink) => {
    const nowIso = new Date().toISOString();
    const kind = classifyFileLink(url);
    return mutate({
      send: () =>
        fileLinksApi.attach(chapter.slug, member.id, targetKind, targetId, {
          clientId,
          url,
          title,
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
            url,
            title,
            kind,
            addedBy: { id: member.id, name: member.name },
            canEdit: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ],
      }),
    });
  };

  const handleRename = async (link: FileLink, nextTitle: string) =>
    (await mutate({
      send: () => fileLinksApi.rename(chapter.slug, member.id, link.id, { title: nextTitle }),
      done: words.renamed,
      optimistic: (current: FileLinks) => ({
        ...current,
        links: current.links.map((one) =>
          one.id === link.id ? { ...one, title: nextTitle } : one,
        ),
      }),
    })) === 'ok';

  const handleRemove = async (link: FileLink, pressed: HTMLElement) => {
    if (removingIds.has(link.id)) return;
    if (!keyboardToNeighbourOf(pressed)) {
      const row = pressed.closest('li');
      const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
      const fallback = neighbour?.querySelector<HTMLElement>('a, button');
      if (fallback) fallback.focus({ preventScroll: true });
      else (addButtonRef.current ?? headingRef.current)?.focus();
    }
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
              <ul aria-label={words.listLabel} className="grid grid-cols-1 divide-y divide-line">
                {linksData.links.map((link) => (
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
                    onRemove={(pressed) => void handleRemove(link, pressed)}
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
                <FileLinkAddForm onAttach={handleAttach} onCancel={closeAdd} />
              ) : (
                <div className="w-fit">
                  <Button
                    ref={addButtonRef}
                    variant="secondary"
                    dense
                    onClick={() => {
                      setEditingId(null);
                      setAdding(true);
                    }}
                  >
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
