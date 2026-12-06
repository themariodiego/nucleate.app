import { expect, it, vi } from 'vitest';
import { api, ask, differentMember } from '../api';
import { denyRecipient, onRecipientDenial, reportMemberRefusal } from './recipient-check';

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

async function refused(status: number) {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status }));
  try {
    return await ask('/api/c/alpha/events/test').catch((error: unknown) => error);
  } finally {
    fetch.mockRestore();
  }
}

it('promotes current session and expected-member failures without an object check', async () => {
  const me = vi.spyOn(api, 'me');
  const notice = vi.fn();
  const stop = onRecipientDenial('alpha', 'first', notice);
  try {
    for (const error of [
      await refused(401),
      await refused(412),
      differentMember,
      await refused(404),
    ]) {
      reportMemberRefusal('alpha', 'first', error, () => true, true);
      expect(notice).toHaveBeenLastCalledWith(error);
    }
    expect(notice).toHaveBeenCalledTimes(4);
    expect(me).not.toHaveBeenCalled();
  } finally {
    stop();
    me.mockRestore();
  }
});

it.each([403, 404])(
  'checks ambiguous %i against the issuing visit before reporting membership loss',
  async (status) => {
    const missing = await refused(status);
    const ended = await refused(404);
    const me = vi.spyOn(api, 'me');
    const notice = vi.fn();
    const stop = onRecipientDenial('alpha', 'first', notice);
    let current = true;
    const report = () => {
      reportMemberRefusal('alpha', 'first', missing, () => current);
    };
    try {
      me.mockResolvedValueOnce({ member: { id: 'first' } } as Awaited<ReturnType<typeof api.me>>);
      report();
      await Promise.resolve();
      expect(me).toHaveBeenCalledWith('alpha', 'first');
      me.mockRejectedValueOnce(new Error('offline'));
      report();
      await Promise.resolve();
      me.mockRejectedValueOnce(ended);
      report();
      current = false;
      await Promise.resolve();
      expect(notice).not.toHaveBeenCalled();
      current = true;
      me.mockRejectedValueOnce(ended);
      report();
      await Promise.resolve();
      expect(notice).toHaveBeenCalledExactlyOnceWith(ended);
    } finally {
      stop();
      me.mockRestore();
    }
  },
);
