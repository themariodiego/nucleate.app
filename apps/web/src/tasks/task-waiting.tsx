import { startingSettings, timeZoneLabel } from '@nucleate/shared';
import type { ReactNode } from 'react';
import { text } from '../text';
import { Card } from '../ui/card';
import { waitingBlock as block, waitingButton as quiet, waitingLine as line } from '../ui/skeleton';

const words = text.tasks;

/** A control under its label, with its line of help where it has one. */
const control = (label: string, shape: string, hint?: ReactNode) => (
  <div className="grid gap-8">
    {line(label)}
    {block(shape)}
    {hint}
  </div>
);
/** A hint that keeps the room of two lines on a phone, as its field does. */
const steady = (said: string) => line(said, 'text-body-sm max-sm:min-h-two-lines');
const [field, lines, menu] = [
  'h-control rounded-field',
  'h-96 rounded-field',
  'h-control-dense rounded-field',
];
const button = block('h-control rounded-control');
// The chapter's time zone is not known yet: the one every chapter starts on stands in for its words.
const aZone = timeZoneLabel(startingSettings.timeZone);

/**
 * The form for a new task while the chapter's tasks, teams and playbooks are asked for: the form's
 * own layout in grey (`ui/skeleton.tsx`), with the title and the buttons of whoever waits, so that
 * nothing moves when the form arrives. Nobody reads or reaches any of it.
 */
export function TaskFormWaiting({ mayPublish }: { mayPublish: boolean }) {
  return (
    <Card aria-busy className="grid w-full max-w-form grid-cols-1 gap-24 justify-self-center">
      <div aria-hidden className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          {line(words.titles[mayPublish ? 'new' : 'suggest'], 'text-title sm:text-title-lg')}
          {line(mayPublish ? words.whatFor : words.decides)}
        </div>
        <div className="grid grid-cols-1 gap-16">
          {mayPublish && (
            <div className="border-b border-line pb-16">
              {control(words.templates.startFrom, menu, line(words.templates.startHint))}
            </div>
          )}
          {control(words.title, field, line(words.titleHint))}
          {control(words.why, lines, steady(words.whyHint))}
          {control(words.done, lines, steady(words.doneHint))}
          {control(words.team, menu)}
          {control(words.size, menu, line(words.sizeHint))}
          {control(words.dueDate, field, line(words.dueHint(aZone)))}
          {control(words.playbook, menu)}
          <div className="grid grid-cols-1 gap-8 pt-8">
            {button}
            {mayPublish && button}
            {/* Save as template and Cancel, quiet buttons: each as wide as its own words, in the
                middle, where the words will be. */}
            {mayPublish && quiet(words.templates.saveAs)}
            {quiet(words.cancel)}
          </div>
        </div>
      </div>
      <p className="sr-only">{text.load.waiting}</p>
    </Card>
  );
}
