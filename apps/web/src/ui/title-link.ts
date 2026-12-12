/**
 * A link to one thing of a list, a team or a task, by its name: the size of a target, in the type
 * of a small title, and broken inside its card however long the name is. A name of two lines
 * keeps room above and below it, as a name of one line has in its target.
 */
export const titleLink =
  'inline-flex min-h-control-dense w-fit max-w-full min-w-control-dense items-center py-8 text-title-sm wrap-anywhere underline underline-offset-4 hover:no-underline active:text-ink-soft';

/** A link in a line of text, such as a task's title in a notification or a submission's address: a word in it, not a 44-pixel pill. */
export const inSentence =
  'text-ink underline underline-offset-4 hover:no-underline active:text-ink-soft';

/**
 * A link styled as a dense secondary pill (44 pixels high), matching Button variant="secondary"
 * dense so navigation and external links sit calmly beside primary actions without adding a second
 * solid-black primary button.
 */
export const secondaryPillLink =
  'inline-flex min-h-control-dense max-w-full min-w-0 items-center justify-center gap-8 rounded-control border border-line-strong bg-surface px-24 py-8 text-body text-ink ease-brand select-none hover:bg-line active:border-ink active:bg-line motion-safe:transition motion-safe:duration-fast motion-safe:active:scale-pressed';
