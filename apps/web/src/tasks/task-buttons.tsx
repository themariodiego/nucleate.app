import type { Task } from '@nucleate/shared';
import type { Written } from './send-task';
import { text } from '../text';
import { Button } from '../ui/button';
import { oncePerGesture } from '../ui/keyboard';

const words = text.tasks;

/**
 * The buttons under the form of a task. For a member who may publish: "Publish task", which sends
 * the form, and under it "Save draft" for a new task or a draft, or "Don’t publish" for a
 * suggestion that waits; a suggestion decided against has the first alone, which takes the
 * decision back. For anybody else, the one that suggests. The one under way shows it, and each
 * takes one press for each gesture: a second click would send the task a second time.
 */
export function TaskButtons({
  task,
  mayPublish,
  sending,
  send,
}: {
  task: Task | undefined;
  mayPublish: boolean;
  /** Where the task that is being sent is to stand, while one is. */
  sending: Written | undefined;
  /** Sends the task to stand so, for the buttons that do not send the form itself. */
  send: (state: 'draft' | 'declined') => void;
}) {
  if (!mayPublish) {
    return (
      <Button type="submit" loading={sending === 'suggested'} {...oncePerGesture()}>
        {words.suggestIt}
      </Button>
    );
  }
  const second = task?.state === 'suggested' ? 'declined' : 'draft';
  return (
    <>
      <Button type="submit" loading={sending === 'open'} {...oncePerGesture()}>
        {words.publish}
      </Button>
      {task?.state !== 'declined' && (
        <Button
          variant="secondary"
          loading={sending === second}
          {...oncePerGesture(() => {
            send(second);
          })}
        >
          {second === 'declined' ? words.decline : words.saveDraft}
        </Button>
      )}
    </>
  );
}
