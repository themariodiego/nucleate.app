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
