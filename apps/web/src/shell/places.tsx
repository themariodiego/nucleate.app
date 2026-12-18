import { whoMay, type MemberAction, type ReviewAction, type RoleAction } from '@nucleate/shared';
import { Notice } from '../home-screen';
import { text } from '../text';
import { Card } from '../ui/card';
import { useMe } from './chapter';

/** An address inside a chapter that is none of its pages. The rail beside it is the way on. */
export function NoPageHere() {
  return (
    <Card>
      <Notice title={text.shell.noPage}>
        <p className="text-body-sm text-ink-soft">{text.shell.choosePlace}</p>
      </Notice>
    </Card>
  );
}

const and = new Intl.ListFormat('en', { type: 'conjunction' });
const or = new Intl.ListFormat('en', { type: 'disjunction' });

/**
 * What a member finds at a page that is not for their role: whose page it is, who may do what it
 * is for, and what they are, in plain words and without an error. All three come from the one
 * permissions function. The rail beside it is the way on.
 */
export function NotForYourRole({
  action,
  saidByTheServer = false,
  takesKeyboard = false,
}: {
  /**
   * Never an action asked of one team: a team's page is for everybody, and who may answer its
   * requests is its team coordinator as well as a lead, which no role says. Nor one asked of a
   * comment, which is its author's whatever their role: no page is for that.
   */
  action: RoleAction | ReviewAction | MemberAction;
  /** The server refused what the shell let through: the role the shell knows is no longer true. */
  saidByTheServer?: boolean;
  /** The title takes the keyboard: the control it was on went with the page it stood on. */
  takesKeyboard?: boolean;
}) {
  const { member, chapter } = useMe();
  const words = text.forRole;
  const who = whoMay(action);
  return (
    <Card>
      <Notice
        title={words.title(and.format(who.map((role) => words.roles[role])))}
        takesKeyboard={takesKeyboard}
      >
        <p className="text-body-sm text-ink-soft">
          {words.only(
            or.format(who.map((role) => text.role[role])),
            chapter.name,
            words.to[action],
          )}
          {!saidByTheServer && ` ${words.youAre(text.role[member.role])}`}
        </p>
      </Notice>
    </Card>
  );
}
