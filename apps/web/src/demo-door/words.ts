/**
 * The words of the demo page, of its inbox, and of what leads to them from the product's screens. Like the components page's, they
 * are kept beside it and not in the app's catalogue: the page is not part of the product, and is
 * left out of production builds with its words.
 */
export const words = {
  link: 'Try it with demo data',
  title: 'Try it with demo data',
  intro:
    'This is a preview. It holds two invented chapters and nothing real, and starts afresh with each new version. Choose who to be. The emails it would have sent are in the demo inbox, below.',
  person: (name: string, role: string) => `${name}, ${role}`,
  back: 'Back to sign-in',
  // Where the door has a code, which is on the preview (answer A18): asked for before anybody is named.
  shut: 'This is a preview, closed to visitors. Enter its code once, and this device stays open.',
  code: {
    label: 'Code',
    // What a code looks like, and what it is called in the Cloudflare dashboard, where the one
    // person who has it finds it. One line on the narrowest phone, 320 wide: about 35 letters.
    hint: 'DEMO_CODE, like xxxx-xxxx-xxxx',
    open: 'Open the preview',
    none: 'Enter the code first.',
    wrong: 'That is not the code. Check it and try again.',
    changed: 'The code has changed. Enter the new one.',
  },
  // The demo inbox (answer A20): no email leaves the preview, and what it would have sent is listed
  // behind the door's code, so that a sign-in link and an invitation can be opened there.
  inbox: {
    // The way to it, in the same words wherever it is offered.
    link: 'Open the demo inbox',
    title: 'Demo inbox',
    intro:
      'No email leaves this preview. What it would have sent to addresses that end in @nucleate.test is listed here for 15 minutes, newest first.',
    // What a press on a link does: in a lead's browser an invitation's link signs the lead out.
    opening:
      'Opening a sign-in or invitation link signs this browser in as the recipient. Each link works once. Notification links open the chapter or stop one kind of email.',
    again: 'Check again',
    back: 'Back to the demo people',
    emails: 'Emails',
    // Never read: the room an address takes in the grey row that stands in while the list comes.
    anAddress: 'alpha.member1@nucleate.test',
    // Read out when the list has come, and not drawn.
    count: (emails: number) =>
      emails === 0 ? 'No emails' : emails === 1 ? '1 email' : `${emails} emails`,
    // An invitation works for 14 days and is listed for 15 minutes: how its email comes back.
    empty:
      'No emails in the last 15 minutes. Ask for a sign-in link or send an invitation. “Send again” on Invitations lists an older invitation anew.',
    notLoaded: 'The inbox could not be loaded. Check again in a moment.',
    kind: {
      'sign-in': 'Sign-in link',
      invitation: 'Invitation',
      mention: 'Mentions',
      review: 'Review results',
      digest: 'Weekly digest',
      'maintainer-feedback': 'Maintainer feedback',
      'release-notes': 'Release notes',
    },
    open: {
      'sign-in': 'Open sign-in link',
      invitation: 'Open invitation',
      mention: 'Open task',
      review: 'Open task',
      digest: 'Open board',
      'maintainer-feedback': 'Open feedback',
      'release-notes': 'Open What’s new',
    },
    stop: {
      mention: 'Stop mention emails',
      review: 'Stop review emails',
      digest: 'Stop weekly digests',
    },
    none: 'None this week.',
    // Read out after a link's words, and not drawn: whose email it is, which the row shows above.
    to: (email: string) => ` to ${email}`,
    // Under the product's own words, wherever those promise an email.
    instead: {
      link: 'This is a preview: no email is sent. A link to an address that ends in @nucleate.test is listed in the demo inbox.',
      invitation:
        'This is a preview: no email is sent. An invitation to an address that ends in @nucleate.test is listed in the demo inbox.',
    },
  },
  // Where a link was asked for by a browser that has not typed the code. On the sign-in screen:
  closed: {
    title: 'This preview is closed to visitors',
    says: 'A sign-in link is made here only for a device that has entered the preview’s code. Enter it once, then ask again.',
    // On the invitations page, for a lead in such a browser who invited or sent again.
    invitation:
      'An invitation is sent from here only by a device that has entered the preview’s code. Enter it once, then send again.',
    toTheCode: 'Enter the code',
  },
  // Why a press did not sign anyone in, and what to do: each in words that fit it. They are said
  // in a toast, which is one line and cuts what does not fit: on a phone 320 wide that line holds
  // 240 pixels, about thirty letters. e2e/na-17.spec.ts measures each of them there.
  offline: 'Offline. Connect, then try again.',
  noSuchPerson: 'Not in the demo data. Reload.',
  failed: 'The server failed. Try again.',
} as const;
