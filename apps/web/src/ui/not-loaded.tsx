import { text } from '../text';
import { Button } from './button';
import { giveKeyboardTo } from './keyboard';

/**
 * What a card says, under the screen's own title, when what it lists could not be loaded: one
 * line, and Try again, which leaves with the line and hands the keyboard to the screen's main
 * content.
 */
export function NotLoaded({ says, retry }: { says: string; retry: () => void }) {
  return (
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <p className="text-body-sm text-ink-soft">{says}</p>
      <Button
        variant="secondary"
        onClick={() => {
          giveKeyboardTo(null);
          retry();
        }}
      >
        {text.load.retry}
      </Button>
    </div>
  );
}
