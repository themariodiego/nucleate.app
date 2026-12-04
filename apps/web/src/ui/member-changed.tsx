import { text } from '../text';
import { titleLink } from './title-link';
const words = text.notifications;
export function MemberChanged({
  message = words.recipientChanged,
  label = words.reload,
  href = location.pathname,
}: { message?: string; label?: string; href?: string } = {}) {
  return (
    <p role="status">
      {message}{' '}
      <a data-member-focus="reload" href={href} className={titleLink}>
        {label}
      </a>
    </p>
  );
}
