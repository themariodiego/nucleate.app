import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { Notice } from '../home-screen';
import { words } from './words';

/**
 * A link on a line of its own. A link in a line of text is underlined; under the pointer the
 * underline goes, and a press turns it the colour of secondary text (docs/DESIGN.md, section 4).
 */
export function LineLink({
  href,
  children,
  ref,
}: {
  href: string;
  children: ReactNode;
  ref?: Ref<HTMLAnchorElement>;
}) {
  return (
    <a
      ref={ref}
      href={href}
      className="inline-flex h-control-dense items-center justify-self-start text-body-sm text-ink underline ease-brand hover:no-underline active:text-ink-soft motion-safe:transition-colors motion-safe:duration-fast"
    >
      {children}
    </a>
  );
}

/**
 * The way from the sign-in screen to the demo page, under the screen's words. In a build for the
 * local app or the preview only, like everything here.
 */
export const DemoLink = () => <LineLink href="/demo">{words.link}</LineLink>;

/** The way back from the demo page to the sign-in screen, for a visitor who is not here to try it. */
export const BackLink = () => <LineLink href="/">{words.back}</LineLink>;

/** The way to the demo inbox, a part of the demo page behind the same door. */
export const InboxLink = () => <LineLink href="/demo/inbox">{words.inbox.link}</LineLink>;

/**
 * Said under the product's own words wherever those promise an email, in a build that sends none
 * (answer A20): what would have been sent is in the demo inbox, and this is the way to it.
 */
export function NoEmailHere({ of }: { of: keyof typeof words.inbox.instead }) {
  return (
    <div className="grid grid-cols-1">
      <p className="text-body-sm text-ink-soft">{words.inbox.instead[of]}</p>
      <InboxLink />
    </div>
  );
}

/**
 * What the sign-in screen shows in the form's place when a link was asked for by a browser that
 * has not typed the demo door's code, which the preview asks for first: that, and where to type
 * it. It says the same whatever address was typed. The form is gone, so its title takes the keyboard.
 */
export function ClosedToVisitors() {
  return (
    <Notice
      takesKeyboard
      title={words.closed.title}
      action={<LineLink href="/demo">{words.closed.toTheCode}</LineLink>}
    >
      <p className="text-body-sm text-ink-soft">{words.closed.says}</p>
    </Notice>
  );
}

/**
 * The same on a screen that stays, the invitations page: a lead who is signed in, and whose
 * browser has not typed the code, invited somebody or sent an invitation again, and the preview
 * made no link. Said in the
 * page's first card as an alert, each time anew (`times`), with the keyboard on the way to the
 * code, which brings the sentence into view wherever the press was. What was typed stays.
 */
export function ClosedHere({ times }: { times: number }) {
  const toTheCode = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    toTheCode.current?.focus();
  }, [times]);
  return (
    // A new alert for each refusal (its key): the same sentence is read out again.
    <div key={times} role="alert" className="grid grid-cols-1">
      <p className="text-body-sm text-red-ink">{words.closed.invitation}</p>
      <LineLink ref={toTheCode} href="/demo">
        {words.closed.toTheCode}
      </LineLink>
    </div>
  );
}
