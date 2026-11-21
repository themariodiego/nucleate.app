/**
 * The words of the demo page and of the link that leads to it. Like the components page's, they
 * are kept beside it and not in the app's catalogue: the page is not part of the product, and is
 * left out of production builds with its words.
 */
export const words = {
  link: 'Try it with demo data',
  title: 'Try it with demo data',
  intro:
    'This is a preview. It holds two invented chapters and nothing real, and starts afresh with each new version. Choose who to be.',
  person: (name: string, role: string) => `${name}, ${role}`,
  back: 'Back to sign-in',
  // Where the door has a code, which is on the preview (answer A18): asked for before anybody is named.
  shut: 'This is a preview, closed to visitors. Enter its code once, and this device stays open.',
  code: {
    label: 'Code',
    // What a code looks like, and where the one person who has it finds it. Two lines at most on
    // the narrowest phone, like every sentence that can take its place: the field keeps that room.
    hint: 'Three groups of four, as in the Cloudflare dashboard.',
    open: 'Open the preview',
    none: 'Enter the code first.',
    wrong: 'That is not the code. Check it and try again.',
    changed: 'The code has changed. Enter the new one.',
  },
  // Why a press did not sign anyone in, and what to do: each in words that fit it. They are said
  // in a toast, which is one line and cuts what does not fit: on a phone 320 wide that line holds
  // 240 pixels, about thirty letters. e2e/na-17.spec.ts measures each of them there.
  offline: 'Offline. Connect, then try again.',
  noSuchPerson: 'Not in the demo data. Reload.',
  failed: 'The server failed. Try again.',
} as const;
