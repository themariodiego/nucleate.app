import { responseStatus } from '../api';
import { text } from '../text';
import { titleLink } from './title-link';

const words = text.notifications;
export function MemberChanged({ error }: { error?: unknown } = {}) {
  const status = responseStatus(error);
  const signedOut = status === 401;
  const removed = status === 404;
  return (
    <p role="status" className="grid gap-8">
      {signedOut ? words.sessionEnded : removed ? words.membershipEnded : words.recipientChanged}
      <a
        data-member-focus="reload"
        href={signedOut || removed ? '/' : location.pathname}
        className={titleLink}
      >
        {signedOut ? text.events.signInAgain : removed ? words.viewAccess : words.reload}
      </a>
    </p>
  );
}
