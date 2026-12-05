import { expect, it, vi } from 'vitest';
import { ask } from '../api';
import { denyRecipient, onRecipientDenial } from './recipient-check';

it('passes the definitive reason to mounted views of only the named chapter and recipient', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  const refusal = await ask('/api/c/alpha/notifications/count').catch((error: unknown) => error);
  fetch.mockRestore();
  const bell = vi.fn();
  const inbox = vi.fn();
  const otherMember = vi.fn();
  const otherChapter = vi.fn();
  const off = [
    onRecipientDenial('alpha', 'first', bell),
    onRecipientDenial('alpha', 'first', inbox),
    onRecipientDenial('alpha', 'second', otherMember),
    onRecipientDenial('beta', 'first', otherChapter),
  ];
  try {
    denyRecipient('alpha', 'first', refusal);
    expect(bell).toHaveBeenCalledExactlyOnceWith(refusal);
    expect(inbox).toHaveBeenCalledExactlyOnceWith(refusal);
    expect(otherMember).not.toHaveBeenCalled();
    expect(otherChapter).not.toHaveBeenCalled();
  } finally {
    for (const stop of off) stop();
  }
  denyRecipient('alpha', 'first', refusal);
  expect(bell).toHaveBeenCalledTimes(1);
  expect(inbox).toHaveBeenCalledTimes(1);
});
