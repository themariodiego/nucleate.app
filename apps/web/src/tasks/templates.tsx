import { templateOf, type NewTemplate, type Task, type Template } from '@nucleate/shared';
import { useRef, useState } from 'react';
import { api, refusalOf, wasAnswered } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { ControlGroup } from '../ui/control-group';
import { oncePerGesture } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import type { Typed } from './send-task';

const words = text.tasks;
const said = words.templates;

/** What the form holds, as a template keeps it: no team and no playbook are empty words in the form, and null in a template. */
export const templateFromTyped = ({ title, why, done, size, teamId, playbookId }: Typed) =>
  templateOf({ title, why, done, size, teamId: teamId || null, playbookId: playbookId || null });

/**
 * The one way the page keeps a template (story 3.8): the server answers, and what was kept is said
 * in a toast. One that was not is said in a toast too: the chapter has one of this title already,
 * its team or playbook is gone, the server refused or did not answer. One save at a time: a press
 * while one is under way does nothing. `onSaved` is for the form, which asks for the templates anew
 * so that its menu offers the new one; `notAllowed` for a page that shows the page for a role when
 * the server says the member may not publish, whatever the page knew of their role.
 */
export function useSaveTemplate(onSaved?: () => void, notAllowed?: () => void) {
  const { chapter } = useMe();
  const [saving, setSaving] = useState(false);
  const showToast = useToast();
  const save = (template: NewTemplate) => {
    if (saving) return;
    setSaving(true);
    const why = {
      templateExists: said.exists,
      noTeam: words.teamGone,
      noPlaybook: words.playbookGone,
    };
    api
      .saveTemplate(chapter.slug, template)
      .then(
        (answer) => {
          if ('refused' in answer) showToast({ message: why[answer.refused] });
          else {
            showToast({ message: said.saved });
            onSaved?.();
          }
        },
        (error: unknown) => {
          if (refusalOf(error) === 'not-allowed' && notAllowed) notAllowed();
          else showToast({ message: wasAnswered(error) ? words.notSaved : said.noAnswer });
        },
      )
      .finally(() => {
        setSaving(false);
      });
  };
  return { saving, save };
}

/**
 * On a task's page, for a member who may publish: one group under the controls that keeps the
 * task's words for the next task like it. The button stays where it is, with the keyboard on it:
 * nothing on the page changes, and the toast says what was kept.
 */
export function TemplateGroup({ task }: { task: Task }) {
  const { saving, save } = useSaveTemplate();
  return (
    <ControlGroup title={said.group}>
      <p className="text-body-sm text-ink-soft">{said.keepsWords}</p>
      <Button
        variant="secondary"
        dense
        loading={saving}
        {...oncePerGesture(() => {
          save(templateOf(task));
        })}
      >
        {said.saveAs}
      </Button>
    </ControlGroup>
  );
}

/**
 * On the form for a new task, for a member who may publish: the chapter's templates in a menu,
 * which fills the form with the chosen one's words (`onChoose`), and under it, while one is chosen,
 * the way to delete that template, a dense secondary button as Assign stands under its menu, which
 * asks first in a sheet. A deleted template leaves the menu and the chapter, and what it put into
 * the form stays, since those words are the member's now; the button that was pressed is gone with
 * the choice, so the keyboard goes to the menu. A template deleted elsewhere a moment ago is said
 * so; either way the templates are asked for anew (`onChanged`). A line under the group parts it
 * from the task's fields, as a line parts the groups of controls on a task's page: it is a tool
 * that fills the form, not the first thing a task says. The server saying that the member may not
 * publish is `notAllowed`, as it is for a save.
 */
export function StartFromTemplate({
  templates,
  onChoose,
  onChanged,
  notAllowed,
}: {
  templates: Template[];
  /** Fills the form with a template's words. */
  onChoose: (template: Template) => void;
  /** The templates changed on the server: they are to be asked for anew. */
  onChanged: () => void;
  /** The server says the member may not publish, whatever the page knew of their role. */
  notAllowed: () => void;
}) {
  const { chapter } = useMe();
  const [chosen, setChosen] = useState('');
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menu = useRef<HTMLSelectElement>(null);
  const showToast = useToast();
  const byTitle = Object.fromEntries<string>([
    ['', said.noTemplate],
    ...templates.map(({ id, title }) => [id, title] as const),
  ]);
  const remove = () => {
    if (deleting) return;
    setDeleting(true);
    setAsking(false);
    api
      .deleteTemplate(chapter.slug, chosen)
      .then(
        () => {
          showToast({ message: said.deleted });
        },
        (error: unknown) => {
          const refusal = refusalOf(error);
          if (refusal === 'not-allowed') notAllowed();
          else if (refusal === 'not-found') showToast({ message: said.gone });
          else showToast({ message: wasAnswered(error) ? words.notMoved : said.noAnswer });
        },
      )
      .finally(() => {
        setDeleting(false);
        setChosen('');
        onChanged();
        menu.current?.focus();
      });
  };
  return (
    <div className="grid grid-cols-1 gap-8 border-b border-line pb-16">
      {/* No room is kept for a second line of help: the hint changes only once the chapter's last
          template is deleted, and the button under it is then gone too. */}
      <Choice
        ref={menu}
        label={said.startFrom}
        hint={templates.length > 0 ? said.startHint : said.noneYet}
        name="template"
        value={chosen}
        options={byTitle}
        onChange={(id) => {
          setChosen(id);
          const template = templates.find((one) => one.id === id);
          if (template) onChoose(template);
        }}
      />
      {chosen !== '' && (
        <div className="grid grid-cols-1 justify-items-start">
          <Button
            variant="secondary"
            dense
            loading={deleting}
            onClick={() => {
              setAsking(true);
            }}
          >
            {said.deleteIt}
          </Button>
        </div>
      )}
      <AskSheet
        open={asking}
        asked={said.deleteAsk}
        onCancel={() => {
          setAsking(false);
        }}
        onConfirm={remove}
      />
    </div>
  );
}
