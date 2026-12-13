import {
  isFoundBy,
  piecesOf,
  taskLimits,
  type CommentDraft,
  type CommentEntry,
} from '@nucleate/shared';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { api, useAnswer } from '../api';
import { useMe } from '../shell/chapter';
import { taskWords } from '../text';
import { Button } from '../ui/button';
import { TextArea } from '../ui/field';
import { NotLoaded } from '../ui/not-loaded';
import { Bar } from '../ui/skeleton';

const words = taskWords.activity;

/** A member a comment mentions, by id and by the name the writer chose them by. */
type Mention = CommentDraft['mentions'][number];
/** A comment as it is written (`commentDraftSchema`): what the writer reads in the field, and whom they chose. */
export type Draft = CommentDraft;
export const emptyDraft: Draft = { text: '', mentions: [] };

/** The body a draft is sent as: each name chosen for a mention written as the member's id, the longest names first so that a name inside another is left whole. */
export function bodyOf({ text: typed, mentions }: Draft): string {
  const byLength = [...mentions].sort((one, other) => other.name.length - one.name.length);
  return byLength.reduce((body, { id, name }) => body.replaceAll(`@${name}`, `@[${id}]`), typed);
}

/** A kept comment as a draft to change: each mention by the name its member has now. */
export const draftOf = (comment: CommentEntry): Draft => ({
  text: piecesOf(comment.body)
    .map((piece) =>
      'words' in piece
        ? piece.words
        : `@${comment.mentions.find(({ id }) => id === piece.mention)?.name ?? piece.mention}`,
    )
    .join(''),
  mentions: comment.mentions,
});

/** The word being typed after an `@` at the caret, if one is: "@Gre" at the end of what was typed so far. */
const partialAt = (typed: string, caret: number) =>
  /(?:^|\s)@([^\s@]*)$/.exec(typed.slice(0, caret))?.[1];

/** How many people the chooser offers at once: a few, narrowed by each letter typed. */
const offered = 6;

/**
 * The people a mention may name, as the chooser offers them under the field: a group "Mention"
 * with a dense button for each, or one line when nobody matches. The components page shows it, so
 * the people are the caller's to give.
 */
export function MentionChoices({
  found,
  onChoose,
}: {
  found: Mention[];
  onChoose: (person: Mention) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="grid grid-cols-1 justify-items-start gap-8">
      <p id={id} className="text-body-sm text-ink-soft">
        {words.mention}
      </p>
      {found.length === 0 ? (
        <p className="text-body-sm text-ink-soft">{words.nobodyMatches}</p>
      ) : (
        <div className="flex flex-wrap gap-8">
          {found.map((person) => (
            <Button
              key={person.id}
              variant="secondary"
              dense
              onClick={() => {
                onChoose({ id: person.id, name: person.name });
              }}
            >
              {words.mentionNamed(person.name)}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The chapter's people who match what was typed after the `@`, each a button that mentions them.
 * The people are asked for when the chooser opens, since only a mention needs them; a paused
 * member, whom a lead is told of, holds nothing and is offered to nobody.
 */
function MentionChooser({
  partial,
  onChoose,
}: {
  partial: string;
  onChoose: (person: Mention) => void;
}) {
  const { chapter, member } = useMe();
  const people = useAnswer(() => api.people(chapter.slug, member.id));
  if (people.state === 'loading') {
    return (
      <p aria-busy className="text-body-sm">
        <Bar>{words.mention}</Bar>
      </p>
    );
  }
  if (people.state === 'refused') {
    return <NotLoaded says={taskWords.peopleNotLoaded} retry={people.retry} />;
  }
  const found = people.data
    .filter((person) => person.status !== 'paused' && isFoundBy(partial, { ...person, skills: [] }))
    .slice(0, offered)
    .map(({ id, name }) => ({ id, name }));
  return <MentionChoices found={found} onChoose={onChoose} />;
}

/**
 * The field a comment is written in (story 3.6): plain words, a few lines at most. An `@` and the
 * first letters of a name open the chooser under the field, with the chapter's people who match;
 * the one chosen stands in the words as `@` and their name, with the keyboard back in the field
 * after it, and is sent as their id (`bodyOf`). Escape closes the chooser; so does typing on past
 * the name. What is typed stays as the caller keeps it (`draft`).
 */
export function CommentField({
  label,
  draft,
  onChange,
  error,
  errorNumber,
  autoFocus = false,
  focusKey,
  ref,
}: {
  label: string;
  draft: Draft;
  onChange: (draft: Draft) => void;
  error?: string | undefined;
  errorNumber?: number | undefined;
  autoFocus?: boolean;
  focusKey?: string;
  ref?: RefObject<HTMLTextAreaElement | null>;
}) {
  const own = useRef<HTMLTextAreaElement>(null);
  const field = ref ?? own;
  const [caret, setCaret] = useState(draft.text.length);
  const [dismissed, setDismissed] = useState<string>();
  // Where the caret goes once a chosen name stands in the words: after it, back in the field.
  const [caretWanted, setCaretWanted] = useState<number>();
  useEffect(() => {
    if (caretWanted === undefined) return;
    field.current?.focus();
    field.current?.setSelectionRange(caretWanted, caretWanted);
    setCaretWanted(undefined);
  }, [caretWanted, field]);
  const partial = partialAt(draft.text, caret);
  const open = partial !== undefined && dismissed !== draft.text;
  const choose = ({ id, name }: Mention) => {
    const before = draft.text.slice(0, caret).replace(/@[^\s@]*$/, `@${name} `);
    const mentions = draft.mentions.some((one) => one.id === id)
      ? draft.mentions
      : [...draft.mentions, { id, name }];
    onChange({ text: before + draft.text.slice(caret), mentions });
    setCaret(before.length);
    setCaretWanted(before.length);
  };
  return (
    <div className="grid w-full grid-cols-1 gap-16">
      <TextArea
        ref={field}
        label={label}
        hint={words.commentHint}
        error={error}
        errorNumber={errorNumber}
        steady
        maxLength={taskLimits.text}
        autoFocus={autoFocus}
        data-member-focus={focusKey}
        value={draft.text}
        onChange={(event) => {
          onChange({ ...draft, text: event.target.value });
          setCaret(event.target.selectionStart);
        }}
        onSelect={(event) => {
          setCaret(event.currentTarget.selectionStart);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            setDismissed(draft.text);
          }
        }}
      />
      {open && <MentionChooser partial={partial} onChoose={choose} />}
    </div>
  );
}
