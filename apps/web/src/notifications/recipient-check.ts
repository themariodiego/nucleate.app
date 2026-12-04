const checks = new EventTarget();

/** A recipient-bound refusal also invalidates other mounted views of that same membership. */
export function checkRecipient(chapter: string, member: string) {
  checks.dispatchEvent(new Event(chapter + '/' + member));
}

export function onRecipientCheck(chapter: string, member: string, check: () => void) {
  const key = chapter + '/' + member;
  checks.addEventListener(key, check);
  return () => {
    checks.removeEventListener(key, check);
  };
}
