import { responseStatus } from '../api';
import { text } from '../text';
import { titleLink } from './title-link';

const words = text.notifications;
export function MemberChanged({
  error,
  heading = false,
}: { error?: unknown; heading?: boolean } = {}) {
  const status = responseStatus(error);
  const signedOut = status === 401;
  const removed = status === 404 || status === 403;
  const message = signedOut
    ? words.sessionEnded
    : removed
      ? words.membershipEnded
      : words.recipientChanged;
  const Group = heading ? 'div' : 'p';
  return (
    <Group role="status" className="grid gap-8">
      {heading ? <h1 className="text-title sm:text-title-lg">{message}</h1> : message}
      <a
        data-member-focus="reload"
        href={signedOut || removed ? '/' : location.pathname}
        className={titleLink}
      >
        {signedOut ? text.events.signInAgain : removed ? words.viewAccess : words.reload}
      </a>
    </Group>
  );
}
