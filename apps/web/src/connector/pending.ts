// A person who is asked to approve and is not signed in signs in first, and is then brought back
// to the request they came with. The request is the address of the consent screen, kept for this
// tab alone while they are away. It names the app that asks and holds nothing secret.
//
// It lasts as far as a sign-in in the same tab does, which the demo page is. A sign-in link that
// opens in another tab, or in the mail app's browser, does not find it and leads to the person's
// home: carrying the way back in the link is left for Epic 11.

const kept = 'request-to-connect';
const consentScreen = '/authorize';

/** Keeps the request this tab is showing, for the way back from signing in. */
export function keepRequest(): void {
  sessionStorage.setItem(kept, `${location.pathname}${location.search}`);
}

/** The request this tab set out to sign in for, if there is one: an address of the consent screen and of nothing else. */
export function requestKept(): string | undefined {
  const request = sessionStorage.getItem(kept);
  return request?.startsWith(`${consentScreen}?`) ? request : undefined;
}

/** The consent screen is open again, or the person is on their way to sign in afresh: nothing is kept. */
export function forgetRequest(): void {
  sessionStorage.removeItem(kept);
}
