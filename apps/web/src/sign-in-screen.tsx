import { DemoLink } from './demo-door/demo-link';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { Field } from './ui/field';
import { useToast } from './ui/toast';

/** What the card says above its field. */
function Words() {
  return (
    <div className="grid gap-8">
      <h1 className="text-title sm:text-title-lg">{text.signIn.title}</h1>
      <p className="text-body-sm text-ink-soft">{text.signIn.notSwitchedOn}</p>
    </div>
  );
}

/**
 * The room the form takes, with nothing in it: its words unseen, and the height of its field and of
 * its button left open. There is no field and no button in it, seen or unseen, so nothing takes the
 * keyboard, or a key, before the form is there.
 */
function RoomForTheForm() {
  return (
    <div aria-hidden className="invisible grid gap-24">
      <Words />
      <div className="grid gap-8">
        <span className="text-body-sm">{text.signIn.email}</span>
        <div className="h-control" />
      </div>
      <div className="h-control" />
    </div>
  );
}

/**
 * Signing in arrives with story 2.1. Until then the form answers honestly and sends nothing.
 *
 * `waiting` is the moment before it is known whether anyone is signed in. The screen then holds its
 * place without showing itself: the logo, and its card with nothing in it yet. So nothing moves
 * when the answer comes, and nobody is shown a form that may not be theirs to fill in.
 */
export function SignInScreen({ waiting = false }: { waiting?: boolean }) {
  const showToast = useToast();

  if (waiting) {
    return (
      <Centred busy>
        <RoomForTheForm />
      </Centred>
    );
  }
  return (
    <Centred>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          showToast({ message: text.signIn.nothingSent });
        }}
        className="grid gap-24"
      >
        <Words />
        <Field label={text.signIn.email} type="email" name="email" autoComplete="email" />
        <Button type="submit">{text.signIn.send}</Button>
        {/* Until sign-in links exist, the demo page is the way in. Not in a production build. */}
        {__LOCAL_OR_PREVIEW__ && <DemoLink />}
      </form>
    </Centred>
  );
}
