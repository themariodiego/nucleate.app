// A time worked, said in words. It is its own small file because two catalogues say it that are
// loaded apart: the Focus screens' words, and the feed's, which the first page carries.
const some = (count: number, one: string) => (count === 1 ? `1 ${one}` : `${count} ${one}s`);

/** A time worked, in whole minutes: "No time", "45 minutes", "1 hour 30 minutes". */
export const timeWorked = (minutes: number) =>
  minutes === 0
    ? 'No time'
    : [
        minutes >= 60 ? some(Math.floor(minutes / 60), 'hour') : '',
        minutes % 60 ? some(minutes % 60, 'minute') : '',
      ]
        .filter(Boolean)
        .join(' ');
