import { submitSchema, taskLimits, type Submit } from '@nucleate/shared';
import { useContext, useRef, useState, type SubmitEvent, type Ref } from 'react';
import { text } from '../text';
import { Button } from '../ui/button';
import { TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { HandIn } from './hand-in-draft';
import { linksIn, wrongIn, type Wrong } from './handing-in';

const words = text.tasks;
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
  sendButton,
}: {
  sending: boolean;
  onSend: (asked: Submit) => void;
  /** The Send for review button, for whoever gives the keyboard to it. */
  sendButton?: Ref<HTMLButtonElement>;
}) {
  const fieldsState = useContext(HandIn);
  if (!fieldsState) throw new Error('SubmitForm needs a task draft');
  const [{ note, links }, setFields] = fieldsState;
  const [wrong, setWrong] = useState<Wrong>({});
  const [tries, setTries] = useState(0);
  const fields = {
    note: useRef<HTMLTextAreaElement>(null),
    links: useRef<HTMLTextAreaElement>(null),
  };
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
          data-member-focus="hand-in-note"
          hint={words.noteHint}
          error={wrong.note}
          errorNumber={tries}
          maxLength={taskLimits.text}
          steady
          aria-required
          value={note}
          onChange={(event) => {
            setFields({ note: event.target.value, links });
            setWrong((before) => ({ ...before, note: undefined }));
          }}
        />
      </div>
      <div className="grid w-full grid-cols-1">
        <TextArea
          ref={fields.links}
          label={words.links}
          data-member-focus="hand-in-links"
          hint={words.linksHint}
          error={wrong.links}
          errorNumber={tries}
          steady
          aria-required
          autoComplete="off"
          spellCheck={false}
          value={links}
          onChange={(event) => {
            setFields({ note, links: event.target.value });
            setWrong((before) => ({ ...before, links: undefined }));
          }}
        />
      </div>
      <Button ref={sendButton} type="submit" loading={sending} {...oncePerGesture()}>
        {words.sendForReview}
      </Button>
    </form>
  );
}
