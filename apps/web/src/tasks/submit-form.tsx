import { submitSchema, taskLimits, type Submit } from '@nucleate/shared';
import { useRef, useState, type SubmitEvent } from 'react';
import { text } from '../text';
import { Button } from '../ui/button';
import { TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { useLeaveGuard } from '../ui/leave-guard';

const words = text.tasks;

/** What is said under each field the shared schema refused. */
interface Wrong {
  note?: string | undefined;
  links?: string | undefined;
}

/** The links field's lines as links: one address on each, with the lines that say nothing let go. */
export const linksIn = (typed: string) =>
  typed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/**
 * What the shared schema's refusals say, each under its field: no note; no link, too many, or one
 * that is no https address (the refusal names its line, so the words need not).
 */
function wrongIn(issues: { path: PropertyKey[]; code: string }[]): Wrong {
  const wrong: Wrong = {};
  for (const { path, code } of issues) {
    const [field, line] = path;
    if (field === 'note') wrong.note ??= words.noNote;
    if (field === 'links') {
      const whole = line === undefined;
      wrong.links ??= whole
        ? code === 'too_big'
          ? words.tooManyLinks
          : words.noLinks
        : words.badLink;
    }
  }
  return wrong;
}

/**
 * The form a holder hands their work in with (story 3.4): a note on what they did and the links
 * that prove it, one per line. The shared schema is asked first, as the route asks it, and what it
 * refuses is said under its field, every such field at once, with the keyboard on the first; nothing
 * is sent until it is whole. Leaving with something typed asks first (`useLeaveGuard`). Once sent,
 * the task is in review and the form is gone: the page shows what was handed in.
 */
export function SubmitForm({
  sending,
  onSend,
}: {
  sending: boolean;
  onSend: (asked: Submit) => void;
}) {
  const [note, setNote] = useState('');
  const [links, setLinks] = useState('');
  const [wrong, setWrong] = useState<Wrong>({});
  const [tries, setTries] = useState(0);
  const fields = {
    note: useRef<HTMLTextAreaElement>(null),
    links: useRef<HTMLTextAreaElement>(null),
  };
  const guard = useLeaveGuard(() => note !== '' || links !== '');
  const send = () => {
    const read = submitSchema.safeParse({ note, links: linksIn(links) });
    if (!read.success) {
      const said = wrongIn(read.error.issues);
      setTries(tries + 1);
      setWrong(said);
      (said.note ? fields.note : fields.links).current?.focus();
      return;
    }
    onSend(read.data);
  };
  return (
    <>
      <form
        noValidate
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          send();
        }}
        className="grid w-full grid-cols-1 justify-items-start gap-16"
      >
        <div className="grid w-full grid-cols-1">
          <TextArea
            ref={fields.note}
            label={words.note}
            hint={words.noteHint}
            error={wrong.note}
            errorNumber={tries}
            maxLength={taskLimits.text}
            steady
            aria-required
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setWrong((before) => ({ ...before, note: undefined }));
            }}
          />
        </div>
        <div className="grid w-full grid-cols-1">
          <TextArea
            ref={fields.links}
            label={words.links}
            hint={words.linksHint}
            error={wrong.links}
            errorNumber={tries}
            steady
            aria-required
            autoComplete="off"
            spellCheck={false}
            value={links}
            onChange={(event) => {
              setLinks(event.target.value);
              setWrong((before) => ({ ...before, links: undefined }));
            }}
          />
        </div>
        <Button type="submit" loading={sending} {...oncePerGesture()}>
          {words.sendForReview}
        </Button>
      </form>
      {guard}
    </>
  );
}
