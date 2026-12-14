import { signInRequestSchema } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type SubmitEvent } from 'react';
import { api, refusalOf } from './api';
import { ClosedToVisitors, DemoLink, NoEmailHere } from './demo-door/demo-link';
import { Notice } from './home-screen';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { Field } from './ui/field';
import { useToast } from './ui/toast';

const privacyLinkClass =
  'inline-flex min-h-control-dense min-w-control-dense items-center justify-self-start text-body-sm text-ink underline underline-offset-4 hover:no-underline active:text-ink-soft';

/** Quiet link to the plain-English privacy page (story 12.4, AC4), rendered outside the sign-in card. */
const privacyLink = (
  <Link to="/privacy" className={privacyLinkClass}>
    {text.signIn.privacy}
  </Link>
);

/** Invisible room for the footer link while the session is being checked, so nothing shifts. */
const privacyLinkSpace = (
  <span aria-hidden className={`invisible ${privacyLinkClass}`}>
    {text.signIn.privacy}
  </span>
);

/** What the card says above its field: how signing in works, or that it is not switched on here. */
function Words({ deleted }: { deleted?: boolean }) {
  return (
    <div className="grid gap-8">
      <h1 className="text-title sm:text-title-lg">{text.signIn.title}</h1>
      <p className="text-body-sm text-ink-soft">
        {__SIGN_IN_LINKS__ ? text.signIn.howItWorks : text.signIn.notSwitchedOn}
      </p>
      {deleted && (
        <p role="status" className="text-body-sm text-ink-soft">
          {text.signIn.accountDeleted}
        </p>
      )}
      {/* The way to the demo page, where a visitor chooses a demo person. Not in a production build. */}
      {__LOCAL_OR_PREVIEW__ && <DemoLink />}
    </div>
  );
}

/**
 * The room the form takes, with nothing in it: its words unseen, and the height of its field and of
 * its button left open. There is no field and no button in it, seen or unseen, so nothing takes the
 * keyboard, or a key, before the form is there.
 */
function RoomForTheForm({ deleted = false }: { deleted?: boolean }) {
  return (
    <div aria-hidden className="invisible grid gap-24">
      <Words deleted={deleted} />
      {__SIGN_IN_LINKS__ && (
        <>
          <div className="grid gap-8">
            <span className="text-body-sm">{text.signIn.email}</span>
            <div className="h-control" />
          </div>
          <div className="h-control" />
        </>
      )}
    </div>
  );
}

/**
 * The way in: an email address, and a link sent to it. What the screen says once a link was asked
 * for is the same for every address, invited or not. A build for a place where sign-in by link
 * does not answer says that instead, and offers no form.
 *
 * `waiting` is the moment before it is known whether anyone is signed in. The screen then holds its
 * place without showing itself: the logo, and its card with nothing in it yet. So nothing moves
 * when the answer comes, and nobody is shown a form that may not be theirs to fill in.
 */
export function SignInScreen({ waiting = false }: { waiting?: boolean }) {
  const showToast = useToast();
  const [sending, setSending] = useState(false);
  /** How often what was typed was not an email address: each time, the field says so afresh. */
  const [refused, setRefused] = useState(0);
  const [rateLimited, setRateLimited] = useState(false);
  const [sentTo, setSentTo] = useState<string>();
  /**
   * Back from "Check your email", with the address that was sent: it is in the field again, for
   * whoever saw a slip in it, and the keyboard is on the field, since the button it was on is gone.
   */
  const [back, setBack] = useState<string>();
  /** The preview asks for its demo door's code before a link is made, and this browser has none. */
  const [closed, setClosed] = useState(false);
  const [accountDeleted] = useState(() => location.search === '?deleted=1');
  useEffect(() => {
    if (accountDeleted && location.search === '?deleted=1') {
      history.replaceState(null, '', '/');
    }
  }, [accountDeleted]);

  if (waiting) {
    return (
      <Centred busy footer={privacyLinkSpace}>
        <RoomForTheForm deleted={accountDeleted} />
      </Centred>
    );
  }
  // Where no link can be sent, the screen promises none: its words, and no field to type into.
  if (!__SIGN_IN_LINKS__) {
    return (
      <Centred footer={privacyLink}>
        <Words deleted={accountDeleted} />
      </Centred>
    );
  }
  if (__LOCAL_OR_PREVIEW__ && closed) {
    return (
      <Centred>
        <ClosedToVisitors />
      </Centred>
    );
  }
  if (sentTo !== undefined) {
    const anotherEmail = () => {
      setSentTo(undefined);
      setBack(sentTo);
    };
    return (
      <Centred>
        <Notice
          takesKeyboard
          title={text.signIn.checkEmail}
          action={
            <Button variant="secondary" onClick={anotherEmail}>
              {text.signIn.anotherEmail}
            </Button>
          }
        >
          <p className="text-body-sm break-words text-ink-soft">{text.signIn.onItsWay(sentTo)}</p>
          {/* Where no email is sent, the demo inbox has it. Not in a production build. */}
          {__LOCAL_OR_PREVIEW__ && <NoEmailHere of="link" />}
        </Notice>
      </Centred>
    );
  }
  const send = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = signInRequestSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!typed.success) {
      setRateLimited(false);
      setRefused(refused + 1);
      return;
    }
    const { email } = typed.data;
    setRefused(0);
    setRateLimited(false);
    setSending(true);
    api
      .askForSignInLink(email)
      .then(
        () => {
          setSentTo(email);
        },
        (error: unknown) => {
          const refusal = refusalOf(error);
          if (refusal === 'unusable') setRefused((times) => times + 1);
          else if (refusal === 'too-many-requests') setRateLimited(true);
          else if (__LOCAL_OR_PREVIEW__ && refusal === 'signed-out') setClosed(true);
          else showToast({ message: text.signIn.notSent });
        },
      )
      .finally(() => {
        setSending(false);
      });
  };
  return (
    <Centred footer={privacyLink}>
      <form noValidate onSubmit={send} className="grid gap-24">
        <Words deleted={accountDeleted} />
        <Field
          label={text.signIn.email}
          type="email"
          name="email"
          autoComplete="email"
          autoFocus={back !== undefined}
          defaultValue={back}
          onChange={() => {
            if (rateLimited) setRateLimited(false);
          }}
          error={refused > 0 ? text.signIn.notAnEmail : undefined}
          errorNumber={refused}
        />
        {rateLimited && (
          <p role="alert" className="w-fit max-w-full text-body-sm leading-reading text-red-ink">
            {text.signIn.tooManyRequests}
          </p>
        )}
        <Button type="submit" loading={sending}>
          {text.signIn.send}
        </Button>
      </form>
    </Centred>
  );
}
