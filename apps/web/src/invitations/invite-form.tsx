import {
  mostInvitedAtOnce,
  signInRequestSchema,
  type InviteRefused,
  type PendingInvitations,
  type Role,
} from '@nucleate/shared';
import {
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type SubmitEvent,
} from 'react';
import { api } from '../api';
import { text } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { giveKeyboardTo, keyboardToNeighbourOf, oncePerGesture } from '../ui/keyboard';
import { Select } from '../ui/select';
import { useToast } from '../ui/toast';

const words = text.invitations;
type Refusal = InviteRefused['refused'][number]['reason'];
type Corrected = 'addresses only' | 'emptied';
interface Person {
  email: string;
  role: Role;
  /** Why the server did not invite this address, when it was last asked. */
  refused?: Refusal | undefined;
}

/** What was typed or pasted, as the addresses the server would read and the words that are none. */
function read(typed: string) {
  const [emails, others] = [new Set<string>(), [] as string[]];
  for (const word of typed.split(/[\s,;]+/).filter(Boolean)) {
    const address = signInRequestSchema.safeParse({ email: word });
    if (address.success) emails.add(address.data.email);
    else others.push(word);
  }
  return { emails: [...emails], others };
}

/**
 * The form that invites: addresses are typed one by one or pasted as a list, each becomes a row
 * with a role of its own, and one press sends them all. Every address stands once, as the server
 * reads it. What is no address stays in the field with a sentence under it, and an address the
 * server refuses keeps its row with the reason: nothing is sent until every row can be. One send
 * takes fifty people: of a longer list the rest waits in the field, and the next press sends it.
 */
export function InviteForm({
  chapter,
  onInvited,
  onUnsure,
}: {
  chapter: string;
  onInvited: (pending: PendingInvitations['invitations']) => void;
  /**
   * What is pending has to be asked anew: the server did not answer whether it invited anybody,
   * or it refused an address that somebody else invited a moment ago.
   */
  onUnsure: () => void;
}) {
  const [people, setPeople] = useState<Person[]>([]);
  const [typed, setTyped] = useState('');
  // What is wrong with what the field holds, and what puts it right: no word left that is no
  // address, or, for addresses that wait their turn, a field with nothing left in it.
  const [error, setError] = useState<{ says: string; number: number; until: Corrected }>();
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const showToast = useToast();
  const reasons = useId();
  const say = (says?: string, until: Corrected = 'addresses only') => {
    setError(says ? { says, number: (error?.number ?? 0) + 1, until } : undefined);
  };
  /** The sentence under the field leaves as soon as what it asked for is done, not at the next send. */
  const type = (value: string) => {
    setTyped(value);
    const nothingWrong = error?.until === 'addresses only' && read(value).others.length === 0;
    if (!value.trim() || nothingWrong) say();
  };

  /**
   * Moves what the field holds into the list, as far as the list has room: addresses beyond the
   * most that one send takes stay in the field for the next. Answers with the list, or with
   * nothing while the field holds a word that is no address.
   */
  const add = (written: string): Person[] | undefined => {
    const { emails, others } = read(written);
    const fresh = emails.filter((email) => !people.some((person) => person.email === email));
    const all = [...people, ...fresh.map((email) => ({ email, role: 'member' as const }))];
    const [list, over] = [all.slice(0, mostInvitedAtOnce), all.slice(mostInvitedAtOnce)];
    setPeople(list);
    setTyped([...others, ...over.map(({ email }) => email)].join(' '));
    if (others.length > 0) say(words.notAddresses(others.length));
    else say(over.length > 0 ? words.tooMany(mostInvitedAtOnce) : undefined, 'emptied');
    return others.length > 0 ? undefined : list;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Enter after an address adds it, and with nothing typed does nothing: sending is the
    // button's, so that a second Enter cannot send somebody before a role was chosen.
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (typed.trim()) add(typed);
  };
  const onPaste = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.getData('text');
    // One word goes into the field as it would anywhere. A list becomes rows at once.
    if (!/[\s,;]/.test(pasted.trim())) return;
    event.preventDefault();
    add(`${typed} ${pasted}`);
  };
  // Another role does not make a refused address one that can be invited: its reason stays.
  const setRole = (email: string, role: Role) => {
    setPeople(people.map((person) => (person.email === email ? { ...person, role } : person)));
  };
  const remove = (email: string, pressed: HTMLElement) => {
    // The row takes its button with it. The keyboard goes to the row that takes its place,
    // without moving the window, and to the field only when no row is left.
    if (!keyboardToNeighbourOf(pressed)) giveKeyboardTo(field.current);
    setPeople(people.filter((person) => person.email !== email));
  };
  const send = (event: SubmitEvent) => {
    event.preventDefault();
    const list = typed.trim() ? add(typed) : people;
    if (list?.length === 0) say(words.nothingToSend);
    if (!list || list.length === 0) {
      // Held back by what the field holds, which may be far above the button: the field comes
      // into view, with the keyboard on it and the reason under it.
      field.current?.focus();
      return;
    }
    setSending(true);
    api
      .invite(
        chapter,
        list.map(({ email, role }) => ({ email, role })),
      )
      .then(
        (answer) => {
          if ('invitations' in answer) {
            setPeople([]);
            say();
            onInvited(answer.invitations);
            showToast({ message: words.sent });
            return;
          }
          const why = (email: string) => answer.refused.find((no) => no.email === email)?.reason;
          setPeople(list.map(({ email, role }) => ({ email, role, refused: why(email) })));
          showToast({ message: words.noneSent });
          onUnsure();
        },
        () => {
          showToast({ message: words.notSent });
          onUnsure();
        },
      )
      .finally(() => {
        setSending(false);
      });
  };

  return (
    <form noValidate onSubmit={send} className="grid grid-cols-1 gap-24">
      <Field
        ref={field}
        label={words.emails}
        hint={words.howToAdd}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="enter"
        value={typed}
        onChange={(event) => {
          type(event.target.value);
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        error={error?.says}
        errorNumber={error?.number ?? 0}
        steady
      />
      {people.length > 0 && (
        <ul aria-label={words.toInvite} className="grid grid-cols-1 gap-16">
          {people.map(({ email, role, refused }, at) => {
            // Said with the row's controls, so that a screen reader hears why the row is refused.
            const reason = refused && { 'aria-describedby': `${reasons}-${at}` };
            return (
              <li key={email} className="grid grid-cols-1 gap-8">
                <span className="break-words">{email}</span>
                {refused && (
                  <span id={`${reasons}-${at}`} className="text-body-sm text-red-ink">
                    {words.refused[refused]}
                  </span>
                )}
                {/* Four pixels apart: on the narrowest phone the two then share a line. */}
                <div className="flex flex-wrap gap-4">
                  <Select
                    label={words.roleFor(email)}
                    options={text.roleName}
                    value={role}
                    onChange={(event) => {
                      setRole(email, event.target.value as Role);
                    }}
                    {...reason}
                  />
                  <Button
                    variant="quiet"
                    dense
                    aria-label={words.removeNamed(email)}
                    {...oncePerGesture((pressed) => {
                      remove(email, pressed);
                    })}
                    {...reason}
                  >
                    {words.remove}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Button type="submit" loading={sending}>
        {words.send}
      </Button>
    </form>
  );
}
