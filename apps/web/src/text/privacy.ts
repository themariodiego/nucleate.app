// Wording for the Privacy page, member data controls, and lead chapter export (story 12.4).
// Imported only by lazy chunks so the shell bundle stays within budget.

export const yourDataWords = {
  title: 'Your data',
  whatFor:
    'Download everything the app holds about you in this chapter, read how data is handled, or delete your account.',
  download: 'Download my data',
  downloaded: 'Your data was downloaded.',
  downloadFailed: 'Not downloaded. Try again.',
  privacyLink: 'Read our privacy page',
  deleteButton: 'Delete my account',
  deleteAsk: {
    title: 'Delete your account?',
    means:
      'Your profile, photo, focus sessions, goals, 1:1 notes, record edits, saved opportunities and notifications will be deleted at once. Your name will be removed from past tasks, comments and events, which stay as Former member. This cannot be undone.',
    confirm: 'Delete my account',
    cancel: 'Cancel',
  },
  lastLead: 'Make another member a lead before deleting your account.',
  lastLeadToast: 'Name another lead first.',
  deleteFailed: 'Not deleted. Try again.',
} as const;

export const chapterExportWords = {
  title: 'Export chapter content',
  whatFor:
    'Download this chapter’s shared tasks, playbooks, events, feed, teams, opportunities, perks, seasons and history as JSON. Member emails, focus sessions, private goals, 1:1s, Growth records, feedback, partner contacts and Slack webhooks are never included.',
  exportButton: 'Export chapter content',
  exported: 'Chapter content exported.',
  exportFailed: 'Not exported. Try again.',
} as const;

export const privacyPageWords = {
  title: 'Privacy',
  intro:
    'Plain words on what nucleate.app stores, where it is stored, how long it stays, and how you stay in control.',
  back: 'Back to sign in',
  backToChapter: (name: string) => `Back to ${name}`,
  sections: [
    {
      id: 'stored',
      heading: 'What is stored',
      items: [
        'Sign-in and email records: your email address, when your account was created, active browser sessions, and your email notification preferences.',
        'Shared chapter work: your profile name and chapter role, teams, tasks you create or hold, comments, submissions, playbooks, events, public feed posts, opportunities, attached file links, and chapter history.',
        'Private member items: your focus sessions and weekly focus goal, personal season goals unless you choose to share one with leads, your Growth contribution record edits unless you share them with a lead, 1:1 agendas and notes (shared only between the two participants), saved opportunities, notifications, app feedback, and whether you connected Claude.',
        'No tracking: the app does not run third-party analytics, ads, or device tracking. Focus sessions record only what you start and stop yourself.',
      ],
    },
    {
      id: 'where',
      heading: 'Where it is stored',
      items: [
        'Chapter workspaces and the sign-in directory are stored in the European Union on Cloudflare D1 and Durable Objects. Each chapter has its own isolated store.',
        'Email delivery uses Resend, which keeps its account and email delivery metadata in the United States.',
        'Platform backups are maintained by Cloudflare for disaster recovery. When you delete your account, your live data is erased at once and disappears from backups as they expire.',
      ],
    },
    {
      id: 'retention',
      heading: 'For how long',
      items: [
        'Active membership data is kept for as long as you belong to the chapter.',
        'Sign-in links are deleted as soon as they are used or after 15 minutes. Invitations expire after 14 days. Sessions expire after 30 idle days.',
        'Notifications are kept for up to 90 days.',
        'Partner business contacts with no recorded activity for 24 months are flagged for manual deletion review.',
        'If a lead removes you, your profile is reduced after 30 days unless you ask for immediate deletion. If you delete your account yourself, your profile details and all private items are erased immediately, and your name on past shared work is replaced with “Former member”.',
      ],
    },
    {
      id: 'rights',
      heading: 'Who is responsible and your rights',
      items: [
        'Data controller: Nucleate HQ and chapter leadership governance details are being confirmed with Nucleate HQ before real chapters sign in.',
        'Take your data with you: any member can download a complete JSON copy of everything held about them from Your profile.',
        'Delete your account: any member can delete their account from Your profile at any time. Sole chapter leads must name another lead first so the chapter is never locked out.',
        'Chapter export: chapter leads can export the chapter’s shared content from Settings. Chapter exports never include private member data, emails, 1:1s, focus sessions, goals, partner contacts, or Slack webhooks.',
      ],
    },
  ],
} as const;
