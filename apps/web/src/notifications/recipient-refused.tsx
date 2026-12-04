import { responseStatus } from '../api';
import { text } from '../text';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { recipientDenied } from './recipient-check';

export function recipientFocus(state: { kind: string; error?: unknown }) {
  return state.kind === 'refused' && recipientDenied(state.error) ? 'denied' : state.kind;
}

export function RecipientRefused({ error, retry }: { error: unknown; retry: () => void }) {
  const status = responseStatus(error);
  if (status === 401)
    return (
      <MemberChanged
        message={text.notifications.sessionEnded}
        label={text.events.signInAgain}
        href="/"
      />
    );
  if (status === 404)
    return (
      <MemberChanged
        message={text.notifications.membershipEnded}
        label={text.notifications.viewAccess}
        href="/"
      />
    );
  return <NotLoaded says={text.notifications.notLoaded} retry={retry} />;
}
