import { chipLook } from './chip';

/**
 * A segmented control (story 3.2): a few names in a row, one of them chosen, which say which part
 * of a screen is shown, as the board's columns are on a phone. It is a row of tabs: the chosen one
 * looks like a selected chip and is said so (`aria-selected`), the arrow keys move along the row
 * and choose as they go, Home and End go to the ends, and Tab leaves the row from the chosen one.
 * The part it shows is the caller's, named by the chosen tab (`tabId`). On a phone the names
 * stand two by two, lined up as one control; from 480 wide they stand in a row.
 */
export function Segmented<Id extends string>({
  label,
  id,
  choices,
  chosen,
  onChoose,
}: {
  label: string;
  /** The row's own id: each tab's is made from it, and the part shown names the chosen one's. */
  id: string;
  choices: readonly { id: Id; name: string }[];
  chosen: Id;
  onChoose: (id: Id) => void;
}) {
  const moveTo = (at: number) => {
    const choice = choices.at(at % choices.length);
    if (!choice) return;
    onChoose(choice.id);
    document.getElementById(tabId(id, choice.id))?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      // On a phone two by two, lined up as one control; from 480 wide a row.
      className="grid grid-cols-2 gap-8 sm:flex sm:flex-wrap"
      onKeyDown={(event) => {
        const at = choices.findIndex((choice) => choice.id === chosen);
        const steps = new Map([
          ['ArrowRight', at + 1],
          ['ArrowLeft', at - 1],
          ['Home', 0],
          ['End', -1],
        ]);
        const to = steps.get(event.key);
        if (to === undefined) return;
        event.preventDefault();
        moveTo(to);
      }}
    >
      {choices.map((choice) => (
        <button
          key={choice.id}
          type="button"
          role="tab"
          id={tabId(id, choice.id)}
          aria-selected={choice.id === chosen}
          tabIndex={choice.id === chosen ? 0 : -1}
          className={`${chipLook(choice.id === chosen)} justify-center`}
          onClick={() => {
            onChoose(choice.id);
          }}
        >
          {choice.name}
        </button>
      ))}
    </div>
  );
}

/** The id of one tab of a segmented control, for the part it shows to name. */
export const tabId = (row: string, choice: string) =>
  `${row}-${choice.replaceAll(/[^a-z0-9-]/gi, '-')}`;
