import {
  oneOnOneLimits,
  type ActionItemToTask,
  type OneOnOne,
  type OneOnOneActionItem,
} from '@nucleate/shared/one-on-ones';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type SubmitEvent } from 'react';
import { oneOnOneWords as words } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { Tag } from '../ui/tag';
import { inSentence } from '../ui/title-link';
import { OneOnOneTaskSheet } from './one-on-one-task-sheet';

export function OneOnOneActionItems({
  chapterSlug,
  oneOnOne,
  onAdd,
  onRemove,
  onTurnIntoTask,
}: {
  chapterSlug: string;
  oneOnOne: OneOnOne;
  onAdd: (id: string, text: string) => Promise<boolean>;
  onRemove: (item: OneOnOneActionItem) => Promise<void>;
  onTurnIntoTask: (item: OneOnOneActionItem, asked: ActionItemToTask) => Promise<boolean>;
}) {
  const [newText, setNewText] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [tries, setTries] = useState(0);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const pendingAdd = useRef<{ id: string; text: string } | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [converting, setConverting] = useState<OneOnOneActionItem | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const sheetTrigger = useRef<HTMLElement | null>(null);

  const handleAdd = async (event: SubmitEvent) => {
    event.preventDefault();
    if (adding || addingRef.current) return;
    const trimmed = newText.trim();
    if (!trimmed) {
      setTries((n) => n + 1);
      setError(words.newActionItemMissing);
      inputRef.current?.focus();
      return;
    }
    const itemId =
      pendingAdd.current?.text === trimmed ? pendingAdd.current.id : crypto.randomUUID();
    pendingAdd.current = { id: itemId, text: trimmed };
    setError(undefined);
    addingRef.current = true;
    setAdding(true);
    setNewText('');
    try {
      const ok = await onAdd(itemId, trimmed);
      if (ok) pendingAdd.current = null;
      else setNewText(trimmed);
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  const handleRemove = async (item: OneOnOneActionItem, index: number) => {
    if (removingId === item.id) return;
    // Decide the next keyboard stop before the row leaves so focus never drops to document.body.
    const remaining = oneOnOne.actionItems.filter((entry) => entry.id !== item.id);
    const neighbor = remaining[index] ?? remaining[index - 1];
    setRemovingId(item.id);
    const moveFocus = () => {
      if (neighbor) {
        const container = rowRefs.current.get(neighbor.id);
        const stop = container?.querySelector<HTMLElement>('a[href], button');
        if (stop) {
          stop.focus();
          return;
        }
      }
      inputRef.current?.focus();
    };
    requestAnimationFrame(moveFocus);
    try {
      await onRemove(item);
    } finally {
      setRemovingId(null);
    }
  };

  const closeSheet = (createdForId?: string) => {
    setConverting(null);
    requestAnimationFrame(() => {
      if (createdForId) {
        const link = rowRefs.current.get(createdForId)?.querySelector<HTMLElement>('a[href]');
        if (link) {
          link.focus();
          return;
        }
      }
      if (sheetTrigger.current?.isConnected) sheetTrigger.current.focus();
      else inputRef.current?.focus();
    });
  };

  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h2 className="text-title-sm">{words.actionItemsSection}</h2>
        <p className="text-body-sm text-ink-soft">{words.actionItemsHint}</p>
      </div>
      <form
        noValidate
        onSubmit={(event) => void handleAdd(event)}
        className="grid grid-cols-1 gap-12"
      >
        <TextArea
          ref={inputRef}
          lines={1}
          autoComplete="off"
          onKeyDown={sendOnEnter}
          label={words.newActionItemLabel}
          hint={words.newActionItemHint(oneOnOneLimits.actionItem)}
          value={newText}
          maxLength={oneOnOneLimits.actionItem}
          error={error}
          errorNumber={tries}
          onChange={(event) => {
            const value = event.target.value;
            setNewText(value);
            if (!value.trim()) pendingAdd.current = null;
            if (error) setError(undefined);
          }}
        />
        <div className="grid justify-items-start">
          <Button type="submit" variant="secondary" loading={adding}>
            {words.addActionItem}
          </Button>
        </div>
      </form>
      {oneOnOne.actionItems.length === 0 ? (
        <p className="text-body-sm text-ink-soft">{words.actionItemsEmpty}</p>
      ) : (
        <ul aria-label={words.actionItemsList} className="grid grid-cols-1 divide-y divide-line">
          {oneOnOne.actionItems.map((item, index) => (
            <li
              key={item.id}
              ref={(node) => {
                if (node) rowRefs.current.set(item.id, node);
                else rowRefs.current.delete(item.id);
              }}
              className="grid grid-cols-1 gap-12 py-16 first:pt-0 last:pb-0"
            >
              <p className="w-fit max-w-full text-body-sm wrap-anywhere">{item.text}</p>
              <div className="flex flex-wrap items-center gap-x-16 gap-y-4">
                {item.task ? (
                  <>
                    <Tag>{words.taskStateLabels[item.task.state]}</Tag>
                    <Link
                      to="/$chapter/task/$id"
                      params={{ chapter: chapterSlug, id: item.task.id }}
                      state={{ pressed: true }}
                      className={`inline-flex min-h-control-dense items-center text-body-sm ${inSentence}`}
                    >
                      {words.viewTask}
                    </Link>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    dense
                    onClick={(event) => {
                      sheetTrigger.current = event.currentTarget;
                      setConverting(item);
                    }}
                  >
                    {words.turnIntoTask}
                  </Button>
                )}
                <div className="-ml-16 sm:ml-0">
                  <Button
                    variant="quiet"
                    dense
                    loading={removingId === item.id}
                    {...oncePerGesture(() => void handleRemove(item, index))}
                  >
                    {words.removeActionItem}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <OneOnOneTaskSheet
        item={converting}
        oneOnOne={oneOnOne}
        onClose={() => {
          closeSheet();
        }}
        onSubmit={async (item, asked) => {
          const ok = await onTurnIntoTask(item, asked);
          if (ok) closeSheet(item.id);
          return ok;
        }}
      />
    </Card>
  );
}
