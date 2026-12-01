import type { GuideContent } from '@nucleate/shared';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { text } from '../text';
import { Button } from '../ui/button';

interface DraftConflictProps {
  field: keyof GuideContent;
  values: string[];
  focus: RefObject<keyof GuideContent | null>;
  choose: (field: keyof GuideContent, value: string) => void;
}

export function GuideDraftConflict({ field, values, focus, choose }: DraftConflictProps) {
  const first = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = first.current;
    if (!button || focus.current !== field) return;
    focus.current = null;
    if (button.form?.contains(document.activeElement) || document.activeElement === document.body)
      button.focus();
  });
  const words = text.playbooks;
  return (
    <fieldset className="grid gap-8">
      <legend className="text-title-sm">{words.competingDraft(words[field])}</legend>
      <p role="alert">{words.chooseDraft}</p>
      <ul className="grid gap-16">
        {values.map((value, index) => {
          const label = field + '-choice-' + String(index);
          return (
            <li key={value} className="grid justify-items-start gap-8">
              <p id={label} className="whitespace-pre-wrap wrap-anywhere">
                {value || words.emptyDraftValue}
              </p>
              <Button
                variant="secondary"
                ref={index === 0 ? first : undefined}
                aria-describedby={label}
                onClick={(event) => {
                  const input = event.currentTarget.form?.elements.namedItem(field);
                  choose(field, value);
                  if (input instanceof HTMLElement) input.focus();
                }}
              >
                {words.keepDraftValue}
              </Button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
