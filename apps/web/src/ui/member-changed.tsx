import { text } from '../text';
import { titleLink } from './title-link';
const words = text.notifications;
export function MemberChanged() {
  return (
    <p role="status">
      {words.recipientChanged}{' '}
      <a data-member-focus="reload" href={location.pathname} className={titleLink}>
        {words.reload}
      </a>
    </p>
  );
}
