import { randomBytes } from 'node:crypto';

// A browser test that needs a chapter of its own starts one through the operator's route, with a
// short name of its own, `gamma-<mark>`, and people of its own, `greta.<mark>@nucleate.test`. The
// local directory keeps every chapter a test started: a reset replaces Alpha and Beta and leaves
// the rest, so a week of runs leaves ten thousand of them, and a whole run of the suite starts
// about five hundred more. A mark must be one that none of them has. Three bytes were not: of
// sixteen million marks ten thousand were taken, and a run of five hundred took one about once
// in three runs, as a 409 on starting the chapter in whichever test drew it (Epic 3's flaky
// start). Six bytes are 2.8e14 marks: a run takes a kept one about once in fifty million runs.

/** Six random bytes as twelve hex digits. @returns {string} */
export const freshMark = () => randomBytes(6).toString('hex');
