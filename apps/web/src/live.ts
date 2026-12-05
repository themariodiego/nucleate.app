import { liveEvents, membershipEndedReason } from '@nucleate/shared';

/** What a tab does with its socket into a chapter: hears of changes, and asks anew when the socket came back. */
export interface LiveHandlers {
  /** One word the store sent: that something changed, never what (`liveEvents`). */
  onEvent: (event: string) => void;
  /** The chapter explicitly ended this member's access. Immediately cover restricted views. */
  onRevoked?: () => void;
  /** Catch a change between the initial HTTP read and the first subscription. */
  onFirstOpen?: () => void;
  /** The socket was opened again after it was lost: what changed meanwhile was not heard. */
  onReopen: () => void;
  /**
   * Whether the tab may still open the chapter, asked once five opens in a row were refused: a
   * session that ended, or a chapter one is no longer in, answers no, and the tab stops asking;
   * a network that is down answers nothing certain, and the tab goes on trying at the longest wait.
   */
  stillAllowed: () => Promise<boolean>;
}

/** How a lost socket is opened again: after 3 seconds, then twice as long each time, a minute at most; and when it is given up. */
export const liveTiming = {
  firstWait: 3000,
  longestWait: 60_000,
  /** Opens refused in a row, with no socket ever opened between them, after which a tab asks whether it may still open the chapter. */
  refusalsAllowed: 5,
} as const;

/** The least of a socket a tab needs: made from an address, and closed; what it tells is heard by `addEventListener`. */
type Socket = Pick<WebSocket, 'addEventListener' | 'close'>;
type MakeSocket = (url: string) => Socket;

/**
 * Keeps a socket to `url` open until the function it answers is called (story 3.2). A socket that
 * is lost is opened again after a wait that doubles from 3 seconds to a minute, and once it is
 * open again the screen is told, so that it asks for what changed meanwhile: a change made while
 * the socket was down is never heard. Two ends: the store closed it on purpose (a clean close with
 * code 1000, as it does for a member who can open the chapter no longer), or five opens in a row
 * were refused before any succeeded and the chapter, asked, says the tab may open it no longer (a
 * session that ended, or a chapter one is no longer in). The browser shows a refused open and a
 * network that is down alike, as an unclean close, so a tab that has lost its network for longer
 * than the five waits asks, is answered nothing certain, and goes on trying at the longest wait.
 */
export function keepLive(
  url: string,
  handlers: LiveHandlers,
  make: MakeSocket = (at) => new WebSocket(at),
): () => void {
  let socket: Socket | undefined;
  let again: ReturnType<typeof setTimeout> | undefined;
  let wanted = true;
  let wait: number = liveTiming.firstWait;
  let refusals = 0;
  let openedOnce = false;
  const connect = () => {
    let opened = false;
    let revoked = false;
    const revoke = () => {
      if (!revoked) handlers.onRevoked?.();
      revoked = true;
    };
    const made = make(url);
    socket = made;
    made.addEventListener('open', () => {
      if (!wanted) return;
      opened = true;
      refusals = 0;
      wait = liveTiming.firstWait;
      if (openedOnce) handlers.onReopen();
      else handlers.onFirstOpen?.();
      openedOnce = true;
    });
    made.addEventListener('message', (event) => {
      if (!wanted) return;
      if (event.data === liveEvents.membershipEnded) revoke();
      else handlers.onEvent(String(event.data));
    });
    made.addEventListener('close', (event) => {
      if (!wanted) return;
      const { wasClean, code } = event;
      if (code === 1000 && event.reason === membershipEndedReason) {
        revoke();
        return;
      }
      if (wasClean && code === 1000) return;
      if (!opened && ++refusals >= liveTiming.refusalsAllowed) {
        refusals = 0;
        void handlers.stillAllowed().then((allowed) => {
          if (!wanted) return;
          if (allowed) later();
          else revoke();
        });
        return;
      }
      later();
    });
  };
  const later = () => {
    again = setTimeout(connect, wait);
    wait = Math.min(wait * 2, liveTiming.longestWait);
  };
  connect();
  return () => {
    wanted = false;
    clearTimeout(again);
    socket?.close();
  };
}
