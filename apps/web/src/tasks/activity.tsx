import { useTaskActivity } from './task-data';
import {
  can,
  dayOf,
  piecesOf,
  taskLimits,
  timeOfDay,
  timeZoneOrDevice,
  whyNotAComment,
  type ActivityEntry,
  type CommentEntry,
} from '@nucleate/shared';
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { TaskCommentMemory, useTaskCommentDraft } from '../use-comment-draft';
import { api, photoAt, refusalOf, wasAnswered } from '../api';
import { RecordWriteRefusal } from '../notifications/recipient-check';
import { enqueueOfflineAction, onOfflineSynced } from '../pwa/offline-queue';
import { isDeviceOffline } from '../pwa/offline-shell';
import { useMe } from '../shell/chapter';
import { taskWords, text } from '../text';
import { offlineWords } from '../text/offline';
import { AskSheet } from '../ui/ask-sheet';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { giveKeyboardTo, oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { RecordEditorReady } from '../ui/member-focus';
import { NotLoaded } from '../ui/not-loaded';
import { Bar } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { bodyOf, CommentField, draftOf, emptyDraft } from './comment-field';

const words = taskWords.activity;

/** A comment's words as a page draws them: as written, with each mention as `@` and the member's name. */
function Body({ comment }: { comment: CommentEntry }) {
  const nameOf = (id: string) => comment.mentions.find((one) => one.id === id)?.name ?? id;
  return (
    <p className="w-fit max-w-full text-body leading-reading wrap-anywhere whitespace-pre-line">
      {piecesOf(comment.body).map((piece, at) =>
        'words' in piece ? (
          piece.words
        ) : (
          <span key={`${at}-${piece.mention}`} className="text-accent-ink">
            @{nameOf(piece.mention)}
          </span>
        ),
      )}
    </p>
  );
}

/** What happened, in words, for the line that names who did it: "asked for changes.", "assigned it to Nora Example.". */
function didOf(event: Exclude<ActivityEntry, CommentEntry>): string {
  const did = words.did[event.kind];
  return typeof did === 'string' ? did : did(event.detail);
}

/**
 * One row of a task's activity (story 3.6): the avatar of whoever did or wrote it, 32 pixels, their
 * name, and for something that happened what it was in the same line ("Greta Example asked for
 * changes."); under that the comment's words, or the reason or comment an event carries; and when,
 * on the reader's own clock, marked "Edited" for a comment that was changed. `children` is drawn in
 * the words' place while a comment is edited, and `controls` under the time for whoever may edit
 * or delete it. The components page shows one, so the photo's address is the caller's to give.
 */
export function ActivityRow({
  entry,
  photo,
  zone,
  controls,
  children,
}: {
  entry: ActivityEntry;
  /** Where the photo of whoever did or wrote it is shown from, or nothing for their letters. */
  photo: string | undefined;
  zone: string;
  controls?: ReactNode;
  children?: ReactNode;
}) {
  const at = new Date(entry.at);
  return (
    <li className="flex gap-8 py-16 first:pt-0 last:pb-0">
      <Avatar size="small" name={entry.by.name} src={photo} alt="" />
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-4">
        <p className="w-fit max-w-form text-body-sm wrap-anywhere">
          {entry.by.name}
          {entry.kind !== 'comment' && <span className="text-ink-soft"> {didOf(entry)}</span>}
          {entry.viaClaude && (
            <>
              {' '}
              <span className="whitespace-nowrap text-ink-soft">· {words.viaClaude}</span>
            </>
          )}
        </p>
        {children ??
          (entry.kind === 'comment' ? (
            <Body comment={entry} />
          ) : (
            (entry.kind === 'given-back' || entry.kind === 'sent-back') && (
              <p className="text-body leading-reading wrap-anywhere whitespace-pre-line">
                {entry.detail}
              </p>
            )
          ))}
        <p className="w-fit text-body-sm text-ink-soft">
          <time dateTime={entry.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
          {entry.kind === 'comment' && entry.editedAt && ` · ${words.edited}`}
          {entry.kind === 'comment' &&
            entry.id.startsWith('pending:') &&
            ` · ${offlineWords.pendingTag}`}
        </p>
        {controls}
      </div>
    </li>
  );
}

/** The key a member's draft of a comment is kept under: for a new one, and for an edit of one of theirs. */
const draftKey = (chapter: string, taskId: string, member: string, comment = '') =>
  `comment:${chapter}:${taskId}:${member}${comment && `:${comment}`}`;

/** What a comment's writer is told under the field when the server refused it, by why. */
const refusedSaid = (refused: string) => (refused === 'noMember' ? words.noMember : words.gone);

/** What a writer is told of a draft that is no comment: nothing in it, or too long by how many letters once each mention is an id. */
function notAComment(body: string): string | undefined {
  const why = whyNotAComment(body);
  if (why === 'tooLong') return words.tooLong(body.trim().length - taskLimits.text);
  return why && words.noComment;
}

/** What the server's refusal of a comment means to its writer: a toast, and the activity asked for anew. */
function useRefusalToast(refresh: () => void) {
  const showToast = useToast();
  const refusedWrite = useContext(RecordWriteRefusal);
  return async (error: unknown) => {
    if (await refusedWrite(error)) return;
    const refusal = refusalOf(error);
    if (refusal === 'not-found' || refusal === 'not-allowed') showToast({ message: words.gone });
    else showToast({ message: wasAnswered(error) ? words.notKept : words.noAnswer });
    refresh();
    return false;
  };
}

interface OptimisticComments {
  add: (entry: CommentEntry) => void;
  confirm: (tempId: string, saved: CommentEntry) => void;
  remove: (tempId: string) => void;
}

/**
 * Writes one field's comment through the one API client, new or in place of `comment`, and says
 * what came of it: a toast for a comment kept or lost without an answer, and under this field why
 * one was refused, which no other field is told. New comments show at once and roll back if the
 * server refuses; while offline, comments queue in FIFO order and send when back online.
 */
function useWriteComment(
  taskId: string,
  taskTitle: string,
  refresh: () => void,
  comment?: string,
  optimistic?: OptimisticComments,
) {
  const { chapter, member } = useMe();
  const showToast = useToast();
  const failed = useRefusalToast(refresh);
  const field = useTaskCommentDraft(draftKey(chapter.slug, taskId, member.id, comment));
  const [refused, setRefused] = useState<string>();
  const [tries, setTries] = useState(0);
  const refuse = (said: string) => {
    setRefused(said);
    setTries((count) => count + 1);
    return false;
  };
  /** Sends a draft; whether it was kept. A draft that is no comment is refused on the page. */
  const write = async (said: string, control: HTMLTextAreaElement | null) => {
    const draft = field.draft ?? emptyDraft;
    const body = bodyOf(draft);
    const wrong = notAComment(body);
    if (wrong) {
      control?.focus();
      return refuse(wrong);
    }
    const trimmed = body.trim();
    const queueOfflineComment = () => {
      enqueueOfflineAction({
        kind: 'task-comment',
        chapter: chapter.slug,
        memberId: member.id,
        memberName: member.name,
        memberPhoto: member.photo,
        taskId,
        taskTitle,
        body: trimmed,
        mentions: draft.mentions,
        commentId: comment,
      });
      field.clearRevision(draft);
      showToast({ message: offlineWords.queuedToast });
      refresh();
      return true;
    };
    if (isDeviceOffline()) {
      setRefused(undefined);
      return queueOfflineComment();
    }
    if (!field.begin()) return false;
    setRefused(undefined);
    let tempId: string | undefined;
    if (!comment && optimistic) {
      tempId = `optimistic:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
      optimistic.add({
        kind: 'comment',
        id: tempId,
        by: { id: member.id, name: member.name, photo: member.photo },
        body: trimmed,
        mentions: draft.mentions,
        at: new Date().toISOString(),
        editedAt: null,
      });
    }
    return api
      .writeComment(chapter.slug, taskId, trimmed, comment, member.id)
      .then(
        (answer) => {
          if ('refused' in answer) {
            if (tempId) optimistic?.remove(tempId);
            return refuse(refusedSaid(answer.refused));
          }
          if (tempId) optimistic?.confirm(tempId, answer);
          const cleared = field.clearRevision(draft);
          showToast({
            message: comment && !cleared && field.hasDraft() ? words.savedEarlier : said,
          });
          refresh();
          return true;
        },
        (error: unknown) => {
          if (tempId) optimistic?.remove(tempId);
          if (!wasAnswered(error) && isDeviceOffline()) return queueOfflineComment();
          return failed(error);
        },
      )
      .finally(field.finish);
  };
  return { draft: field.draft, setDraft: field.setDraft, busy: field.busy, refused, tries, write };
}

/** The field a new comment is written in, with Add comment, at the end of the activity. */
function NewComment({
  taskId,
  taskTitle,
  refresh,
  optimistic,
}: {
  taskId: string;
  taskTitle: string;
  refresh: () => void;
  optimistic: OptimisticComments;
}) {
  const writer = useWriteComment(taskId, taskTitle, refresh, undefined, optimistic);
  const field = useRef<HTMLTextAreaElement>(null);
  const add = async () => {
    const pressed = document.activeElement;
    if (
      (await writer.write(words.added, field.current)) === false &&
      document.activeElement === pressed
    )
      field.current?.focus();
  };
  return (
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <CommentField
        ref={field}
        label={words.comment}
        focusKey="new-comment"
        draft={writer.draft ?? emptyDraft}
        onChange={writer.setDraft}
        error={writer.refused}
        errorNumber={writer.tries}
      />
      <Button
        variant="secondary"
        loading={writer.busy}
        {...oncePerGesture(() => {
          void add();
        })}
      >
        {words.add}
      </Button>
    </div>
  );
}

/**
 * A comment the member may do something with: Edit for its author, Delete for its author and a
 * lead (answer A40), under it; while it is edited, the field in the words' place with Save and
 * Cancel under it, and the edit kept in the browser as a new comment is. Whichever button stands
 * where the pressed one was takes the keyboard (`KeyboardPlace`), and the buttons are keyed so
 * that Save and Cancel leave as a pair: Edit takes it back when either goes.
 */
function CommentRow({
  taskId,
  taskTitle,
  comment,
  zone,
  mayEdit,
  mayDelete,
  refresh,
  onDelete,
}: {
  taskId: string;
  taskTitle: string;
  comment: CommentEntry;
  zone: string;
  mayEdit: boolean;
  mayDelete: boolean;
  refresh: () => void;
  onDelete: () => void;
}) {
  const { chapter } = useMe();
  const writer = useWriteComment(taskId, taskTitle, refresh, comment.id);
  const { draft, setDraft } = writer;
  const editor = useRef<HTMLTextAreaElement>(null);
  const editorReady = useContext(RecordEditorReady);
  const [openedHere, setOpenedHere] = useState(false);
  const editing = Boolean(draft);
  useLayoutEffect(() => {
    if (editing && editor.current) editorReady?.(editor.current);
  }, [editing, editorReady]);
  // A quiet button's own padding is pulled back, so that its word stands under the words above.
  const controls = (
    <KeyboardPlace>
      <div className="-ml-24 flex flex-wrap gap-8">
        {draft ? (
          <>
            <Button
              key="save"
              data-member-focus={comment.id + ':save'}
              variant="secondary"
              dense
              loading={writer.busy}
              {...oncePerGesture(() => {
                void writer.write(words.saved, editor.current);
              })}
            >
              {words.save}
            </Button>
            <Button
              key="cancel"
              data-member-focus={comment.id + ':cancel'}
              variant="quiet"
              dense
              onClick={() => {
                setDraft(undefined);
              }}
            >
              {words.cancel}
            </Button>
          </>
        ) : (
          <>
            {mayEdit && (
              <Button
                key="edit"
                variant="quiet"
                dense
                onClick={() => {
                  setOpenedHere(true);
                  setDraft(draftOf(comment));
                }}
              >
                {words.edit}
              </Button>
            )}
            {mayDelete && (
              <Button key="delete" variant="quiet" dense onClick={onDelete}>
                {words.delete}
              </Button>
            )}
          </>
        )}
      </div>
    </KeyboardPlace>
  );
  return (
    <ActivityRow
      entry={comment}
      photo={photoAt(chapter.slug, comment.by.photo)}
      zone={zone}
      controls={controls}
    >
      {draft && (
        <CommentField
          label={words.editComment}
          draft={draft}
          onChange={setDraft}
          error={writer.refused}
          errorNumber={writer.tries}
          ref={editor}
          focusKey={comment.id}
          autoFocus={openedHere || !editorReady}
        />
      )}
    </ActivityRow>
  );
}

/** The activity in grey while it is on its way: one row's room. */
const waiting = (
  <p aria-busy className="text-body-sm">
    <Bar>{words.none}</Bar>
  </p>
);

/**
 * A task's activity (story 3.6), under what the member can do with it: everything that happened to
 * the task on the board and every comment on it, oldest first, each row with who and when on the
 * reader's own clock; then the field for a new comment. The author alone edits a comment, the
 * author or a lead deletes one (the one permissions function; answer A40), an edited one is
 * marked, and a deleted one is gone. The page hears from the chapter's store when something
 * changed (`heard`) and asks for the activity anew, quietly, so a comment somebody else adds shows
 * while the page stands.
 */
export function Activity({
  taskId,
  taskTitle = '',
  heard,
}: {
  taskId: string;
  taskTitle?: string;
  heard: number;
}) {
  const { chapter, member } = useMe();
  const loaded = useTaskActivity(chapter.slug, member.id, taskId);
  const memory = useContext(TaskCommentMemory);
  const [optimisticList, setOptimisticList] = useState<CommentEntry[]>([]);
  const serverEntries = loaded.state === 'ready' ? loaded.data : undefined;
  const entries = serverEntries
    ? [
        ...serverEntries,
        ...optimisticList.filter(
          (entry) => !serverEntries.some((existing) => existing.id === entry.id),
        ),
      ]
    : undefined;
  useEffect(() => {
    if (!serverEntries) return;
    const serverIds = new Set(serverEntries.map((entry) => entry.id));
    setOptimisticList((prev) => {
      const next = prev.filter((entry) => !serverIds.has(entry.id));
      return next.length === prev.length ? prev : next;
    });
  }, [serverEntries]);
  useEffect(() => {
    if (!memory || !entries) return;
    const prefix = draftKey(chapter.slug, taskId, member.id) + ':';
    const surviving = new Set(
      entries.filter((entry) => entry.kind === 'comment').map((entry) => prefix + entry.id),
    );
    for (const key of memory.keys()) {
      if (!key.startsWith(prefix) || surviving.has(key)) continue;
      memory.delete(key);
      try {
        localStorage.removeItem(key);
      } catch {
        // A withdrawn row also loses its memory-only edit.
      }
    }
  }, [memory, entries, chapter.slug, taskId, member.id]);
  // Asked anew each time the store says the task changed; the first hearing is the first change.
  const refresh = useRef(loaded.refresh);
  refresh.current = loaded.refresh;
  useEffect(() => {
    if (heard > 0) refresh.current();
  }, [heard]);
  const askAnew = () => {
    refresh.current();
  };
  useEffect(
    () =>
      onOfflineSynced(chapter.slug, member.id, () => {
        setOptimisticList([]);
        refresh.current();
      }),
    [chapter.slug, member.id],
  );
  const optimistic: OptimisticComments = {
    add: (entry) => {
      setOptimisticList((prev) => [...prev, entry]);
    },
    confirm: (tempId, saved) => {
      setOptimisticList((prev) => prev.map((entry) => (entry.id === tempId ? saved : entry)));
    },
    remove: (tempId) => {
      setOptimisticList((prev) => prev.filter((entry) => entry.id !== tempId));
    },
  };
  const zone = timeZoneOrDevice(member.timeZone);
  const showToast = useToast();
  const failed = useRefusalToast(askAnew);
  const [deleting, setDeleting] = useState<CommentEntry>();
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const remove = (comment: CommentEntry) => {
    setDeleting(undefined);
    void api.deleteComment(chapter.slug, taskId, comment.id, member.id).then(() => {
      setOptimisticList((prev) => prev.filter((entry) => entry.id !== comment.id));
      showToast({ message: words.deleted });
      askAnew();
      // The row has gone, and the button that was pressed with it: the list's heading takes the keyboard.
      giveKeyboardTo(heading.current);
    }, failed);
  };
  const may = (comment: CommentEntry) => ({
    mayEdit:
      !comment.id.startsWith('pending:') &&
      !comment.id.startsWith('optimistic:') &&
      can(member, 'edit-comments', { author: comment.by.id }),
    mayDelete:
      !comment.id.startsWith('pending:') &&
      !comment.id.startsWith('optimistic:') &&
      can(member, 'delete-comments', { author: comment.by.id }),
  });
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-16 border-t border-line pt-24">
      <h2 id={id} ref={heading} tabIndex={-1} className="text-body-sm text-ink-soft">
        {words.title}
      </h2>
      {loaded.state === 'loading' && waiting}
      {loaded.state === 'refused' && <NotLoaded says={words.notLoaded} retry={loaded.retry} />}
      {entries &&
        (entries.length === 0 ? (
          <p className="text-body-sm text-ink-soft">{words.none}</p>
        ) : (
          <ul aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
            {entries.map((entry) =>
              entry.kind === 'comment' && Object.values(may(entry)).some(Boolean) ? (
                <CommentRow
                  key={entry.id}
                  taskId={taskId}
                  taskTitle={taskTitle}
                  comment={entry}
                  zone={zone}
                  {...may(entry)}
                  refresh={askAnew}
                  onDelete={() => {
                    setDeleting(entry);
                  }}
                />
              ) : (
                <ActivityRow
                  key={entry.id}
                  entry={entry}
                  photo={photoAt(chapter.slug, entry.by.photo)}
                  zone={zone}
                />
              ),
            )}
          </ul>
        ))}
      <NewComment taskId={taskId} taskTitle={taskTitle} refresh={askAnew} optimistic={optimistic} />
      <AskSheet
        open={deleting !== undefined}
        asked={words.deleteAsk}
        onCancel={() => {
          setDeleting(undefined);
        }}
        onConfirm={() => {
          if (deleting) remove(deleting);
        }}
      />
    </section>
  );
}
