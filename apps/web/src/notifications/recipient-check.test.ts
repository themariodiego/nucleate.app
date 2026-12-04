import { expect, it, vi } from 'vitest';
import { checkRecipient, onRecipientCheck } from './recipient-check';

it('rechecks each mounted view of only the named chapter and recipient', () => {
  const bell = vi.fn();
  const inbox = vi.fn();
  const otherMember = vi.fn();
  const otherChapter = vi.fn();
  const off = [
    onRecipientCheck('alpha', 'first', bell),
    onRecipientCheck('alpha', 'first', inbox),
    onRecipientCheck('alpha', 'second', otherMember),
    onRecipientCheck('beta', 'first', otherChapter),
  ];
  try {
    checkRecipient('alpha', 'first');
    expect(bell).toHaveBeenCalledTimes(1);
    expect(inbox).toHaveBeenCalledTimes(1);
    expect(otherMember).not.toHaveBeenCalled();
    expect(otherChapter).not.toHaveBeenCalled();
  } finally {
    for (const stop of off) stop();
  }
  checkRecipient('alpha', 'first');
  expect(bell).toHaveBeenCalledTimes(1);
  expect(inbox).toHaveBeenCalledTimes(1);
});
