import { keyboardIsOnPage } from '../ui/keyboard';

type Selection = [number, number, 'forward' | 'backward' | 'none'];
export interface ProposalFocus {
  name: string;
  selection?: Selection;
}

/** The editor leaves the DOM for account verification. Keep only the owner's keyboard position. */
export function positionIn(form: HTMLFormElement | null): ProposalFocus | undefined {
  const active = document.activeElement;
  if (!form?.contains(active)) return;
  if (active instanceof HTMLButtonElement) return { name: 'submitProposal' };
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    if (active.selectionStart === null || active.selectionEnd === null)
      return { name: active.name };
    return {
      name: active.name,
      selection: [active.selectionStart, active.selectionEnd, active.selectionDirection ?? 'none'],
    };
  }
}

export function resumePosition(form: HTMLFormElement | null, position: ProposalFocus) {
  // A link may have requested title focus when this card mounted again. A later shell choice wins.
  const active = document.activeElement;
  if (!keyboardIsOnPage() && !(active?.tagName === 'H1' && active.closest('main')?.contains(form)))
    return;
  const control = form?.elements.namedItem(position.name);
  if (!(control instanceof HTMLElement)) return;
  control.focus();
  if (
    position.selection &&
    (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)
  ) {
    control.setSelectionRange(...position.selection);
  }
}
