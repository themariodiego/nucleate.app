import type { RefObject } from 'react';
import { planningWords as words, text } from '../text';
import { Button } from '../ui/button';
import { TextArea } from '../ui/field';

/** A published event permits copying private edits. Only an unpublished draft offers another save. */
export function DraftComparison({
  changes,
  published,
  result,
  choose,
}: {
  changes: ComparedField[];
  published: boolean;
  result: RefObject<HTMLParagraphElement | null>;
  choose: (keepEdits: boolean) => void;
}) {
  return (
    <section className="grid gap-16 border-t border-line pt-16" aria-label={text.planning.compare}>
      <p role="alert" tabIndex={-1} ref={result}>
        {published ? words.publishedConflict : words.conflict}
      </p>
      <ComparedFields changes={changes} published={published} />
      {!published && (
        <div className="flex flex-wrap gap-12">
          <Button
            variant="secondary"
            onClick={() => {
              choose(true);
            }}
          >
            {text.planning.useEdits}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              choose(false);
            }}
          >
            {text.planning.useSaved}
          </Button>
        </div>
      )}
    </section>
  );
}

interface ComparedField {
  label: string;
  saved: string;
  edited: string;
  localLabel?: string;
}

export function ComparedFields({
  changes,
  published = false,
}: {
  changes: ComparedField[];
  published?: boolean;
}) {
  return changes.map(({ label, saved, edited, localLabel }) => (
    <div key={label} className="grid min-w-0 gap-8">
      <h2 className="text-title-sm">{label}</h2>
      <dl className="grid gap-8">
        <div>
          <dt className="text-body-sm text-ink-soft">{text.planning.storedValues}</dt>
          <dd className="whitespace-pre-wrap wrap-anywhere">{saved || words.emptyValue}</dd>
        </div>
        {!published && (
          <div>
            <dt className="text-body-sm text-ink-soft">{localLabel ?? text.planning.localValue}</dt>
            <dd className="whitespace-pre-wrap wrap-anywhere">{edited || words.emptyValue}</dd>
          </div>
        )}
      </dl>
      {published && <TextArea lines={1} readOnly label={words.copyValue(label)} value={edited} />}
    </div>
  ));
}
