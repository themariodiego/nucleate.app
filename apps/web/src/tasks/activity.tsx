import {
  can,
  commentDraftSchema,
  commentSchema,
  dayOf,
  piecesOf,
  timeOfDay,
  timeZoneOrDevice,
  type ActivityEntry,
  type CommentEntry,
} from '@nucleate/shared';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { api, photoAt, refusalOf, useAnswer, wasAnswered } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { giveKeyboardTo, oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { NotLoaded } from '../ui/not-loaded';
import { Sheet } from '../ui/sheet';
import { Bar } from '../ui/skeleton';
import { useToast } from '../ui/toast';
import { bodyOf, CommentField, draftOf, emptyDraft, type Draft } from './comment-field';

const words = text.tasks.activity;

/** A comment's words as a page draws them: as written, with each mention as `@` and the member's name. */
function Body({ comment }: { comment: CommentEntry }) {
  const nameOf = (id: string) => comment.mentions.find((one) => one.id === id)?.name ?? id;
  return (
    <p className="text-body leading-reading wrap-anywhere whitespace-pre-line">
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
 * the words' place while a comment is edited, and `controls` under the time for the author. The
 * components page shows one, so the photo's address is the caller's to give.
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
        <p className="text-body-sm wrap-anywhere">
          {entry.by.name}
          {entry.kind !== 'comment' && <span className="text-ink-soft"> {didOf(entry)}</span>}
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
        <p className="text-body-sm text-ink-soft">
          <time dateTime={entry.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
          {entry.kind === 'comment' && entry.editedAt && ` · ${words.edited}`}
        </p>
        {controls}
      </div>
    </li>
  );
}

/**
 * A comment being written survives a reload and a visit elsewhere (`docs/ENGINEERING.md`, section
 * 5): it is kept in this browser for this member and this task, and goes when the comment is sent.
 * A browser that keeps nothing still holds the draft until the page is left.
 */
function useKeptDraft(key: string) {
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const read = commentDraftSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
      return read.success ? read.data : emptyDraft;
    } catch {
      return emptyDraft;
    }
  });
  const change = (next: Draft) => {
    setDraft(next);
    try {
      if (next.text === '') localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Kept until the page is left, and no longer.
    }
  };
  return [draft, change] as const;
}

/** What a comment's writer is told under the field when the server refused it, by why. */
const refusedSaid = (refused: string) => (refused === 'noMember' ? words.noMember : words.gone);

/**
 * Writes comments through the one API client, and says what came of it: a toast for a comment
 * kept, deleted or lost without an answer, and under the field why one was refused. The activity is
 * asked for anew after every answer, so that what is shown is what the store holds.
 */
function useWriteComment(taskId: string, refresh: () => void) {
  const { chapter } = useMe();
  const showToast = useToast();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [tries, setTries] = useState(0);
  const failed = (error: unknown) => {
    const refusal = refusalOf(error);
    if (refusal === 'not-found' || refusal === 'not-allowed') showToast({ message: words.gone });
    else showToast({ message: wasAnswered(error) ? words.notKept : words.noAnswer });
    refresh();
    return false;
  };
  /** Sends a draft, new or in place of `comment`; whether it was kept. A draft that is no comment is refused on the page. */
  const write = async (draft: Draft, said: string, comment?: string) => {
    if (busy) return false;
    const read = commentSchema.safeParse({ body: bodyOf(draft) });
    if (!read.success) {
      setRefused(words.noComment);
      setTries(tries + 1);
      return false;
    }
    setBusy(true);
    setRefused(undefined);
    return api.writeComment(chapter.slug, taskId, read.data.body, comment).then(
      (answer) => {
        setBusy(false);
        if ('refused' in answer) {
          setRefused(refusedSaid(answer.refused));
          setTries(tries + 1);
          return false;
        }
        showToast({ message: said });
        refresh();
        return true;
      },
      (error: unknown) => {
        setBusy(false);
        return failed(error);
      },
    );
  };
  const remove = (comment: string) =>
    api.deleteComment(chapter.slug, taskId, comment).then(() => {
      showToast({ message: words.deleted });
      refresh();
      return true;
    }, failed);
  return { busy, refused, tries, write, remove };
}

type Writer = ReturnType<typeof useWriteComment>;

/** The field a new comment is written in, with Add comment, at the end of the activity. */
function NewComment({ taskId, writer }: { taskId: string; writer: Writer }) {
  const { chapter, member } = useMe();
  const [draft, setDraft] = useKeptDraft(`comment:${chapter.slug}:${taskId}:${member.id}`);
  const field = useRef<HTMLTextAreaElement>(null);
  const add = async () => {
    if (await writer.write(draft, words.added)) setDraft(emptyDraft);
    else field.current?.focus();
  };
  return (
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <CommentField
        ref={field}
        label={words.comment}
        draft={draft}
        onChange={setDraft}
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
 * The author's own comment: Edit and Delete under it, and while it is edited the field in the
 * words' place with Save and Cancel under it. Whichever button stands where the pressed one was
 * takes the keyboard (`KeyboardPlace`): Edit, once Save or Cancel has gone.
 */
function OwnComment({
  comment,
  zone,
  writer,
  onDelete,
}: {
  comment: CommentEntry;
  zone: string;
  writer: Writer;
  onDelete: () => void;
}) {
  const { chapter } = useMe();
  const [draft, setDraft] = useState<Draft>();
  const save = async () => {
    if (draft && (await writer.write(draft, words.saved, comment.id))) setDraft(undefined);
  };
  // A quiet button's own padding is pulled back, so that its word stands under the words above.
  const controls = (
    <KeyboardPlace>
      <div className="-ml-24 flex flex-wrap gap-8">
        {draft ? (
          <>
            <Button
              variant="secondary"
              dense
              loading={writer.busy}
              {...oncePerGesture(() => {
                void save();
              })}
            >
              {words.save}
            </Button>
            <Button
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
            <Button
              variant="quiet"
              dense
              onClick={() => {
                setDraft(draftOf(comment));
              }}
            >
              {words.edit}
            </Button>
            <Button variant="quiet" dense onClick={onDelete}>
              {words.delete}
            </Button>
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
          autoFocus
        />
      )}
    </ActivityRow>
  );
}

/**
 * The question before a comment goes: Delete, then Cancel last, at the bottom, where a second tap
 * on a phone lands once the sheet has risen under the finger, and with the keyboard (the one rule
 * for a sheet's buttons, `docs/DESIGN.md`).
 */
function DeleteSheet({
  open,
  onCancel,
  onDelete,
}: {
  open: boolean;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) cancel.current?.focus();
  }, [open]);
  const asked = words.deleteAsk;
  return (
    <Sheet label={asked.title} open={open} onClose={onCancel}>
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h2 className="text-title-sm">{asked.title}</h2>
          <p className="text-body-sm text-ink-soft">{asked.means}</p>
        </div>
        <div className="grid grid-cols-1 gap-12">
          <Button
            {...oncePerGesture(() => {
              restOfGestureGoesNowhere();
              onDelete();
            })}
          >
            {asked.delete}
          </Button>
          <Button ref={cancel} variant="secondary" {...oncePerGesture(onCancel)}>
            {asked.cancel}
          </Button>
        </div>
      </div>
    </Sheet>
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
 * reader's own clock; then the field for a new comment. The author alone edits or deletes a
 * comment (the one permissions function), an edited one is marked, and a deleted one is gone. The
 * page hears from the chapter's store when something changed (`heard`) and asks for the activity
 * anew, quietly, so a comment somebody else adds shows while the page stands.
 */
export function Activity({ taskId, heard }: { taskId: string; heard: number }) {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.activity(chapter.slug, taskId));
  // Asked anew each time the store says the task changed; the first hearing is the first change.
  const refresh = useRef(loaded.refresh);
  refresh.current = loaded.refresh;
  useEffect(() => {
    if (heard > 0) refresh.current();
  }, [heard]);
  const zone = timeZoneOrDevice(member.timeZone);
  const writer = useWriteComment(taskId, () => {
    refresh.current();
  });
  const [deleting, setDeleting] = useState<CommentEntry>();
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const remove = (comment: CommentEntry) => {
    setDeleting(undefined);
    void writer.remove(comment.id).then((gone) => {
      // The row has gone, and the button that was pressed with it: the list's heading takes the keyboard.
      if (gone) giveKeyboardTo(heading.current);
    });
  };
  const own = (entry: ActivityEntry): entry is CommentEntry =>
    entry.kind === 'comment' && can(member, 'edit-comments', { author: entry.by.id });
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-16 border-t border-line pt-24">
      <h2 id={id} ref={heading} tabIndex={-1} className="text-body-sm text-ink-soft">
        {words.title}
      </h2>
      {loaded.state === 'loading' && waiting}
      {loaded.state === 'refused' && <NotLoaded says={words.notLoaded} retry={loaded.retry} />}
      {loaded.state === 'ready' &&
        (loaded.data.length === 0 ? (
          <p className="text-body-sm text-ink-soft">{words.none}</p>
        ) : (
          <ul aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
            {loaded.data.map((entry) =>
              own(entry) ? (
                <OwnComment
                  key={entry.id}
                  comment={entry}
                  zone={zone}
                  writer={writer}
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
      <NewComment taskId={taskId} writer={writer} />
      <DeleteSheet
        open={deleting !== undefined}
        onCancel={() => {
          setDeleting(undefined);
        }}
        onDelete={() => {
          if (deleting) remove(deleting);
        }}
      />
    </section>
  );
}
