import { demoPeopleSchema } from '@nucleate/shared';
import { useEffect, useRef, useState } from 'react';
import { ask, refusalOf, useAnswer } from '../api';
import { announceSessionChange } from '../session-change';
import { proposalAfterSignIn } from '../events/proposal-return';
import { requestKept } from '../connector/pending';
import { CouldNotLoad } from '../home-screen';
import { Button } from '../ui/button';
import { Centred } from '../ui/centred';
import { Field } from '../ui/field';
import { giveKeyboardTo } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { DemoInbox } from './demo-inbox';
import { BackLink, InboxLink } from './demo-link';
import { words } from './words';

// What the page asks the server. Not in the app's API client, which every build carries: these
// routes exist where this page does, in a build for the local app or the preview.
const demoPeople = async () => demoPeopleSchema.parse(await (await ask('/api/demo/people')).json());
const signInAs = (person: string) => ask(`/api/demo/session/${person}`, 'POST');
const sendCode = (code: string) => ask('/api/demo/code', 'POST', code);

/** Why a press on a person did not sign anyone in, in the words that fit what went wrong. */
function whyNot(error: unknown) {
  // A browser that is offline cannot be told anything by the server: say that, and not that it failed.
  if (!navigator.onLine) return words.offline;
  return refusalOf(error) === 'not-found' ? words.noSuchPerson : words.failed;
}

/** Why a typed code opened nothing, in the words that fit what went wrong. */
function whyShut(error: unknown) {
  if (!navigator.onLine) return words.offline;
  return refusalOf(error) === 'signed-out' ? words.code.wrong : words.failed;
}

function Words({ intro = words.intro }: { intro?: string }) {
  return (
    <div className="grid gap-8">
      <h1 className="text-title sm:text-title-lg">{words.title}</h1>
      <p className="text-body-sm text-ink-soft">{intro}</p>
    </div>
  );
}

// Whether this browser was last shown the people: a mark of its own, which says nothing of the
// code. With it the page draws the people's room while it waits, and without it the form's, so
// that nothing moves when the answer comes, for a browser that has typed the code and for one
// that has not. A browser that keeps no marks gets the form's room.
const mark = 'demo-door';
const sawThePeople = () => {
  try {
    return localStorage.getItem(mark) === 'people';
  } catch {
    return false;
  }
};
const remember = (people: boolean) => {
  try {
    if (people) localStorage.setItem(mark, 'people');
    else localStorage.removeItem(mark);
  } catch {
    // Nothing is kept, and the page only moves once more as it opens.
  }
};

/** How long the people take no press after they are drawn where the code's form stood, in milliseconds. */
const settling = 700;

/**
 * The room the code's form takes, with nothing in it: what the card holds while it is not yet
 * known whether this browser gets the form or the people (docs/DESIGN.md, section 4). It has no
 * field and no button, seen or unseen, so nothing takes the keyboard before the form is there.
 */
function RoomForTheForm() {
  return (
    <div aria-hidden className="invisible grid gap-24">
      <Words intro={words.shut} />
      <div className="grid gap-8">
        <span className="text-body-sm">{words.code.label}</span>
        <div className="h-control" />
        <p className="text-body-sm max-sm:min-h-two-lines">{words.code.hint}</p>
      </div>
      <div className="grid gap-8">
        <div className="h-control" />
        <div className="h-control-dense" />
      </div>
    </div>
  );
}

/**
 * What the demo page shows where the door has a code and this browser has not typed it yet, which
 * is on the preview: a field for the code, and nobody's name. `onOpened` is called once the server
 * has taken the code. `changed` says the form is shown because the code is no longer the one this
 * browser typed, and the form says so.
 *
 * What is wrong with a try is said under the field, as an alert, so it is read out however the
 * form was sent. Then the keyboard goes to the field, once the sentence is drawn, so that the next
 * try can be typed at once. While a try is on its way the hint stands there again.
 */
function CodeForm({ onOpened, changed }: { onOpened: () => void; changed: boolean }) {
  const [typed, setTyped] = useState('');
  const [sending, setSending] = useState(false);
  // Each refusal has its number, so that the same sentence twice is two refusals, said twice.
  const [refused, setRefused] = useState<{ why: string; number: number } | undefined>(
    changed ? { why: words.code.changed, number: 0 } : undefined,
  );
  const refusals = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (refused) giveKeyboardTo(field.current);
  }, [refused]);
  const refuse = (why: string) => {
    setSending(false);
    refusals.current += 1;
    setRefused({ why, number: refusals.current });
  };
  const send = () => {
    if (sending) return;
    // A code is small letters and digits in groups of four, and has no o, i or l. A phone's
    // keyboard may have made a capital, and a person a space where a hyphen belongs, or none, or
    // one of those letters for the digit it looks like: the form forgives each.
    const letters = typed.toLowerCase().replace(/[^0-9a-z]/g, '');
    const symbols = letters.replace(/o/g, '0').replace(/[il]/g, '1');
    const code = symbols.replace(/(.{4})(?=.)/g, '$1-');
    if (!code) {
      refuse(words.code.none);
      return;
    }
    setRefused(undefined);
    setSending(true);
    sendCode(code).then(onOpened, (error: unknown) => {
      refuse(whyShut(error));
    });
  };
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="grid gap-24"
    >
      <Words intro={words.shut} />
      <Field
        ref={field}
        label={words.code.label}
        hint={words.code.hint}
        error={refused?.why}
        {...(refused && { errorNumber: refused.number })}
        steady
        name="code"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
      />
      <div className="grid gap-8">
        <Button type="submit" loading={sending}>
          {words.code.open}
        </Button>
        <BackLink />
      </div>
    </form>
  );
}

/**
 * The demo page: everyone in the demo data, chapter by chapter, and one press to be signed in as
 * any of them, with no password and no email. Local app and preview only. On the preview it asks
 * for the door's code first, once on each device (answer A18). At `/demo/inbox` the same door
 * stands before the demo inbox, which takes the people's place (answer A20).
 */
export default function DemoDoor() {
  const chapters = useAnswer(demoPeople);
  const [entering, setEntering] = useState<string>();
  // What is known of the door beyond the server's last answer: nothing yet, that this browser has
  // just typed the code, or that a press was refused because the code has changed since.
  const [door, setDoor] = useState<'unknown' | 'opened' | 'changed'>('unknown');
  const showToast = useToast();
  // A second press where the form's button stood must not sign anybody in: the people take no
  // press until a moment after they are drawn in the form's place.
  const pressFrom = useRef(0);
  const drawn = chapters.state === 'ready';
  useEffect(() => {
    if (chapters.state !== 'loading') remember(drawn);
    if (!drawn || door !== 'opened') return;
    pressFrom.current = performance.now() + settling;
    // The form is gone, and the keyboard with it: it goes to the screen that took its place.
    giveKeyboardTo(null);
  }, [chapters.state, drawn, door]);
  /** The door refused a browser it had let in: the code has changed, and is asked for anew. */
  const shutAgain = () => {
    // The form follows, so its room is what the card keeps meanwhile.
    remember(false);
    setDoor('changed');
    chapters.retry();
  };
  const enter = (person: string, chapter: string) => {
    if (performance.now() < pressFrom.current) return;
    setEntering(person);
    signInAs(person).then(
      // Back to the request to connect they came to sign in for, or straight to their chapter's
      // home: by the way in, its waiting card would come and go first.
      async () => {
        announceSessionChange();
        location.assign(requestKept() ?? (await proposalAfterSignIn()) ?? `/${chapter}/home`);
      },
      (error: unknown) => {
        setEntering(undefined);
        if (navigator.onLine && refusalOf(error) === 'signed-out') shutAgain();
        else showToast({ message: whyNot(error) });
      },
    );
  };

  if (chapters.state === 'refused' && chapters.refusal === 'signed-out') {
    const opened = () => {
      pressFrom.current = Infinity;
      remember(true);
      setDoor('opened');
      chapters.retry();
    };
    return (
      <Centred>
        <CodeForm onOpened={opened} changed={door === 'changed'} />
      </Centred>
    );
  }
  if (chapters.state === 'refused') return <CouldNotLoad retry={chapters.retry} />;
  if (chapters.state === 'loading' && !sawThePeople()) {
    return (
      <Centred busy>
        <RoomForTheForm />
      </Centred>
    );
  }
  // The inbox, for a browser the door lets in, and already while the door answers one that has
  // typed the code before: it asks for its emails meanwhile.
  if (location.pathname === '/demo/inbox') return <DemoInbox onShut={shutAgain} />;
  if (chapters.state === 'loading') {
    // This browser has typed the code, so the people follow: their page in grey, with their room.
    return (
      <Centred busy>
        {/* One column as wide as the card, as the people's page has: the words break alike. */}
        <div aria-hidden className="grid grid-cols-1 gap-24">
          <Words />
          {/* A bar for each person: two chapters of five. */}
          {[0, 1].map((chapter) => (
            <div key={chapter} className="grid gap-8">
              <div className="h-control-dense" />
              {[0, 1, 2, 3, 4].map((person) => (
                <div key={person} className="h-control-dense rounded-control bg-line" />
              ))}
            </div>
          ))}
          {/* The room of the way to the inbox and of the way back. */}
          <div className="grid">
            <div className="h-control-dense" />
            <div className="h-control-dense" />
          </div>
        </div>
      </Centred>
    );
  }
  return (
    <Centred>
      {/* One column as wide as the card. On the narrowest phone the longest name's button is a
          few pixels wider than that, and would widen the words with it: they would then break
          otherwise than in the room that was kept for them, and the page would move as it came. */}
      <div className="grid grid-cols-1 gap-24">
        <Words />
        {chapters.data.map(({ slug, name, people }) => (
          <section key={slug} aria-labelledby={`demo-${slug}`} className="grid gap-8">
            <h2 id={`demo-${slug}`} className="flex h-control-dense items-center text-title-sm">
              {name}
            </h2>
            {people.map(({ person, name: who, role }) => (
              <Button
                key={person}
                variant="secondary"
                dense
                loading={entering === person}
                onClick={() => {
                  if (!entering) enter(person, slug);
                }}
              >
                {words.person(who, role)}
              </Button>
            ))}
          </section>
        ))}
        <div className="grid">
          <InboxLink />
          <BackLink />
        </div>
      </div>
    </Centred>
  );
}
