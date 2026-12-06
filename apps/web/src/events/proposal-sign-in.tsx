import { useChapterRecovery } from '../shell/chapter-route';
import { useId } from 'react';
import { Button } from '../ui/button';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { keyboardIsOnPage } from '../ui/keyboard';
import { titleLink } from '../ui/title-link';
import { keepProposalReturn } from './proposal-return';

export function ProposalMemberChanged({
  focus = false,
  listFocused = false,
}: {
  focus?: boolean;
  listFocused?: boolean;
}) {
  const { chapter } = useMe();
  const recovery = useChapterRecovery(true, true);
  const explanation = useId();
  const notice = (
    <div className="grid justify-items-start gap-16">
      <p id={explanation} role="alert" className="text-body-sm text-ink-soft">
        {text.proposals.memberChanged}
      </p>
      <Button
        variant="secondary"
        aria-describedby={explanation}
        ref={(button) => {
          if (focus && button && keyboardIsOnPage()) button.focus();
        }}
        onClick={() => {
          location.reload();
        }}
      >
        {text.proposals.reload}
      </Button>
    </div>
  );
  return recovery(
    notice,
    <>
      {notice}
      {listFocused && (
        <a
          className={titleLink}
          data-chapter-recovery-focus
          href={'/' + chapter.slug + '/events/proposals'}
        >
          {text.proposals.mine}
        </a>
      )}
    </>,
  );
}

export function ProposalSignIn({
  item,
  section = 'proposals',
  editing = false,
  focus = false,
}: {
  item: string;
  section?: 'proposals' | 'review' | 'drafts';
  editing?: boolean;
  focus?: boolean;
}) {
  const recovery = useChapterRecovery(true, true);
  const explanation = useId();
  const { chapter, member } = useMe();
  return recovery(
    <div className="grid justify-items-start gap-8">
      <p id={explanation} role="alert" className="text-body-sm text-ink-soft">
        {editing ? text.proposals.signInForDraft : text.proposals.signInToRead}
      </p>
      <a
        href="/"
        aria-describedby={explanation}
        ref={(link) => {
          if (focus && link && keyboardIsOnPage()) link.focus();
        }}
        className={titleLink}
        onClick={() => {
          keepProposalReturn(chapter.slug, member.id, item, section);
        }}
      >
        {text.events.signInAgain}
      </a>
    </div>,
  );
}
