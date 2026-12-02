import { useMe } from '../shell/chapter';
import { text } from '../text';
import { keyboardIsOnPage } from '../ui/keyboard';
import { titleLink } from '../ui/title-link';
import { keepProposalReturn } from './proposal-return';

export function ProposalSignIn({ item, editing = false }: { item: string; editing?: boolean }) {
  const { chapter, member } = useMe();
  return (
    <div className="grid justify-items-start gap-8">
      <p role="alert" className="text-body-sm text-ink-soft">
        {editing ? text.proposals.signInForDraft : text.proposals.signInToRead}
      </p>
      <a
        href="/"
        ref={(link) => {
          if (editing && link && keyboardIsOnPage()) link.focus();
        }}
        className={titleLink}
        onClick={() => {
          keepProposalReturn(chapter.slug, member.id, item);
        }}
      >
        {text.events.signInAgain}
      </a>
    </div>
  );
}
