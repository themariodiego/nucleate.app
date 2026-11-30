import { typedTheCode } from '../demo/door-code';
import { inboxTakes } from '../demo/inbox';
import { servedIn } from '../environment';

// Where an email is a row of the outbox and nothing is sent: the local app, whose tests read the
// outbox, and the preview, whose outbox is the demo inbox behind the demo door's code (answer A20;
// docs/ARCHITECTURE.md, section 6). A row is a link that works, so the three rules below stand
// together, and every route that makes or opens a link takes them from here. Production is named
// here once a provider sends, with a limiter and the email's words (Epic 12, question Q48).

/** Lets a request through where an email is a row of the outbox: 404 anywhere else. */
export const whereEmailIsKept = servedIn('local', 'preview');

/**
 * Lets through whoever may have an email written: anybody in the local app, and on the preview a
 * browser that has typed the demo door's code. Any other is answered 401 before the address is
 * looked at, so the refusal says nothing of whose it is. A build without the demo module has no
 * door and no inbox: there nobody may.
 */
export const mayHaveEmailWritten = __LOCAL_OR_PREVIEW__ ? typedTheCode : servedIn();

/** Whether an email to this address is written here (`inboxTakes`): to none without the demo module. */
export const outboxTakes = (env: Env, email: string): boolean =>
  __LOCAL_OR_PREVIEW__ &&
  ['local', 'preview'].includes(env.ENVIRONMENT ?? '') &&
  inboxTakes(env, email);
