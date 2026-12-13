import { roles, type MemberChange, type Person } from '@nucleate/shared';
import { useState } from 'react';
import { peopleWords, text } from '../text';
import { Button } from '../ui/button';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { movedOutside } from '../ui/directory-focus';
import { Sheet } from '../ui/sheet';

const words = peopleWords;

/** The question a change asks before it is made: its title, what it means, and its button. */
function questionOf(person: Person, change: MemberChange, isMe: boolean, chapter: string) {
  const ask = words.ask;
  if ('role' in change) {
    const role = text.role[change.role];
    return isMe
      ? {
          title: ask.ownRole(role),
          means: ask.ownRoleMeans(chapter),
          button: words.make(text.roleName[change.role]),
        }
      : {
          title: ask.role(person.name, role),
          means: '',
          button: words.make(text.roleName[change.role]),
        };
  }
  if (change.status === 'paused') {
    return {
      title: ask.pause(person.name),
      means: ask.pauseMeans(chapter),
      button: ask.pauseButton,
    };
  }
  if (change.status === 'active') {
    return {
      title: ask.resume(person.name),
      means: ask.resumeMeans(chapter),
      button: ask.resumeButton,
    };
  }
  return {
    title: ask.remove(person.name, chapter),
    means: ask.removeMeans(chapter),
    button: ask.removeButton,
  };
}

/**
 * What a lead can change of one member, in a sheet: each other role, a pause or a resume,
 * removing them, and the way to correct their XP; of themselves, their own role only. Every change is a question first, which takes
 * the sheet's place with its own button and Cancel, and the keyboard goes to that button: Enter
 * makes it, and Escape, Cancel or a press on the dimmed page change nothing. A key held down, or
 * the second click of a double click, does not answer the question it opened.
 */
export function ChangeSheet({
  person,
  isMe,
  chapter,
  open,
  onClose,
  onConfirm,
  canCorrectXp,
  onCorrectXp,
}: {
  person: Person;
  isMe: boolean;
  chapter: string;
  open: boolean;
  onClose: (restoreFocus?: boolean) => void;
  onConfirm: (change: MemberChange) => void;
  /** Whether the lead may correct this member's XP, as the one permissions function says. */
  canCorrectXp: boolean;
  /** Leads to the page where this member's XP is corrected (story 8.1). */
  onCorrectXp: () => void;
}) {
  const [asked, setAsked] = useState<MemberChange>();
  const choose = (change: MemberChange) =>
    oncePerGesture(() => {
      setAsked(change);
    });
  const otherRoles = roles.filter((role) => role !== person.role);
  const available =
    asked &&
    ('role' in asked
      ? asked.role !== person.role
      : !isMe &&
        (asked.status === 'removed' ||
          (asked.status === 'active') === (person.status === 'paused')));
  if (asked && !available) setAsked(undefined);
  const question = available && questionOf(person, asked, isMe, chapter);
  const close = () => {
    setAsked(undefined);
    onClose();
  };
  return (
    <Sheet
      label={person.name}
      open={open}
      onClose={(result) => {
        setAsked(undefined);
        onClose(result !== movedOutside);
      }}
    >
      <KeyboardPlace>
        {asked && question ? (
          <div className="grid grid-cols-1 gap-24">
            <div className="grid grid-cols-1 gap-8">
              <h2 className="text-title-sm break-words">{question.title}</h2>
              {question.means && <p className="text-body-sm text-ink-soft">{question.means}</p>}
            </div>
            <div className="grid grid-cols-1 gap-12">
              <Button
                {...oncePerGesture(() => {
                  setAsked(undefined);
                  onConfirm(asked);
                })}
              >
                {question.button}
              </Button>
              <Button variant="secondary" onClick={close}>
                {words.cancel}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-24">
            <div className="grid grid-cols-1 gap-4">
              <h2 className="text-title-sm break-words">{person.name}</h2>
              <p className="text-body-sm text-ink-soft">
                {[text.roleName[person.role], person.status === 'paused' && words.paused]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-12">
              {otherRoles.map((role) => (
                <Button key={role} variant="secondary" {...choose({ role })}>
                  {words.make(text.roleName[role])}
                </Button>
              ))}
              {!isMe && (
                <>
                  <Button
                    variant="secondary"
                    {...choose({ status: person.status === 'paused' ? 'active' : 'paused' })}
                  >
                    {person.status === 'paused' ? words.resume : words.pause}
                  </Button>
                  <Button variant="secondary" {...choose({ status: 'removed' })}>
                    {words.remove(chapter)}
                  </Button>
                </>
              )}
              {canCorrectXp && (
                <Button variant="secondary" {...oncePerGesture(onCorrectXp)}>
                  {words.correctXp}
                </Button>
              )}
              <Button variant="quiet" onClick={close}>
                {words.cancel}
              </Button>
            </div>
          </div>
        )}
      </KeyboardPlace>
    </Sheet>
  );
}
