import { z } from './zod';

/** Replacement name kept on past shared items once a member deletes their account (story 12.4). */
export const formerMemberName = 'Former member';

const safeSlug = (slug: string) =>
  slug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'chapter';

/** Sanitized download filename for a member's own personal data export (`GET /me/export`). */
export function memberExportFilename(chapterSlug: string): string {
  return `nucleate-${safeSlug(chapterSlug)}-my-data.json`;
}

/** Sanitized download filename for a lead's chapter content export (`GET /export`). */
export function chapterExportFilename(chapterSlug: string): string {
  return `nucleate-${safeSlug(chapterSlug)}-chapter-export.json`;
}

/** Refusal when the sole active lead attempts to delete their account before naming another lead. */
export const deleteAccountRefusedSchema = z.object({
  refused: z.literal('lastLead'),
});
export type DeleteAccountRefused = z.infer<typeof deleteAccountRefusedSchema>;

/** Server response after a member deletes their account in a chapter. */
export const deleteAccountResultSchema = z.object({
  deleted: z.literal(true),
  remainingChapters: z.int().nonnegative(),
});
export type DeleteAccountResult = z.infer<typeof deleteAccountResultSchema>;

/** Structured JSON export of everything the app holds about one member in a chapter (AC1). */
export const memberDataExportSchema = z.object({
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  chapter: z.object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
  }),
  account: z.object({
    email: z.string().nullable(),
    createdAt: z.iso.datetime().nullable(),
  }),
  profile: z.object({
    id: z.string(),
    name: z.string(),
    role: z.string(),
    status: z.string(),
    email: z.string().nullable(),
    line: z.string(),
    work: z.string(),
    skills: z.array(z.string()),
    wants: z.array(z.string()),
    timeZone: z.string().nullable(),
    showEmail: z.boolean(),
    showWorking: z.boolean(),
    photo: z
      .object({
        id: z.string(),
        createdAt: z.iso.datetime(),
      })
      .nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime().nullable(),
  }),
  teams: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      coordinator: z.boolean(),
      joinedAt: z.iso.datetime(),
    }),
  ),
  joinRequests: z.array(
    z.object({
      teamId: z.string(),
      teamName: z.string(),
      status: z.string(),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime().nullable(),
    }),
  ),
  onboardingProgress: z.array(
    z.object({
      stepId: z.string(),
      stepTitle: z.string(),
      completedAt: z.iso.datetime(),
    }),
  ),
  tasks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      why: z.string(),
      done: z.string(),
      size: z.string(),
      state: z.string(),
      due: z.string().nullable(),
      team: z.string().nullable(),
      roles: z.array(z.string()),
      createdAt: z.iso.datetime(),
      publishedAt: z.iso.datetime().nullable(),
    }),
  ),
  comments: z.array(
    z.object({
      id: z.string(),
      taskId: z.string(),
      taskTitle: z.string(),
      body: z.string(),
      viaClaude: z.boolean(),
      createdAt: z.iso.datetime(),
      editedAt: z.iso.datetime().nullable(),
    }),
  ),
  submissions: z.array(
    z.object({
      id: z.string(),
      taskId: z.string(),
      taskTitle: z.string(),
      note: z.string(),
      links: z.array(z.string()),
      viaClaude: z.boolean(),
      createdAt: z.iso.datetime(),
    }),
  ),
  publications: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      title: z.string(),
      body: z.string(),
      publishedAt: z.iso.datetime().nullable(),
    }),
  ),
  feedActivity: z.array(
    z.object({
      itemId: z.string(),
      kind: z.enum(['cheer', 'comment']),
      body: z.string().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  events: z.object({
    owned: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        startsAt: z.iso.datetime(),
        endsAt: z.iso.datetime(),
        publishedAt: z.iso.datetime().nullable(),
      }),
    ),
    signups: z.array(
      z.object({
        eventId: z.string(),
        eventTitle: z.string(),
        status: z.string(),
        deviceZone: z.string().nullable(),
        createdAt: z.iso.datetime(),
      }),
    ),
    attended: z.array(
      z.object({
        eventId: z.string(),
        eventTitle: z.string(),
      }),
    ),
    crewRoles: z.array(
      z.object({
        eventId: z.string(),
        eventTitle: z.string(),
        roleName: z.string(),
      }),
    ),
  }),
  proposals: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      goal: z.string(),
      audience: z.string(),
      needs: z.string(),
      roughDate: z.string(),
      budgetMinor: z.int(),
      currency: z.string(),
      status: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
  proposalComments: z.array(
    z.object({
      id: z.string(),
      proposalId: z.string(),
      proposalTitle: z.string(),
      body: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
  playbooks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.string(),
      purpose: z.string(),
      owner: z.boolean(),
      authoredVersions: z.array(z.int()),
      createdAt: z.iso.datetime(),
    }),
  ),
  playbookSuggestions: z.array(
    z.object({
      id: z.string(),
      guideId: z.string(),
      guideTitle: z.string(),
      body: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
  fileLinksAdded: z.array(
    z.object({
      id: z.string(),
      targetKind: z.string(),
      targetId: z.string(),
      url: z.string(),
      title: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
  focusSessions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      taskId: z.string().nullable(),
      minutes: z.int().nullable(),
      startedAt: z.iso.datetime(),
      endedAt: z.iso.datetime().nullable(),
      workedSeconds: z.int().nullable(),
      done: z.string().nullable(),
      shared: z.boolean(),
    }),
  ),
  weeklyFocusGoalHours: z.int().nullable(),
  xp: z.object({
    total: z.int(),
    entries: z.array(
      z.object({
        id: z.string(),
        amount: z.int(),
        kind: z.string(),
        taskId: z.string().nullable(),
        eventId: z.string().nullable(),
        reason: z.string(),
        by: z.string().nullable(),
        createdAt: z.iso.datetime(),
      }),
    ),
  }),
  rankChoice: z.boolean().nullable(),
  perkRequests: z.array(
    z.object({
      id: z.string(),
      perkId: z.string(),
      perkName: z.string(),
      requestedAt: z.iso.datetime(),
      confirmedAt: z.iso.datetime().nullable(),
      confirmedBy: z.string().nullable(),
    }),
  ),
  growthRecord: z.object({
    entries: z.array(
      z.object({
        entryKey: z.string(),
        customText: z.string().nullable(),
        hidden: z.boolean(),
        updatedAt: z.iso.datetime(),
      }),
    ),
    sharedWithLeads: z.array(
      z.object({
        leadName: z.string(),
        sharedAt: z.iso.datetime(),
      }),
    ),
    roleHistory: z.array(
      z.object({
        role: z.string(),
        startedAt: z.iso.datetime(),
        endedAt: z.iso.datetime(),
      }),
    ),
  }),
  seasonGoals: z.array(
    z.object({
      id: z.string(),
      seasonName: z.string().nullable(),
      title: z.string(),
      note: z.string(),
      sharedWithLeads: z.boolean(),
      linkedTaskIds: z.array(z.string()),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
    }),
  ),
  oneOnOnes: z.array(
    z.object({
      id: z.string(),
      withMember: z.string(),
      roleInMeeting: z.enum(['lead', 'member']),
      date: z.string(),
      agenda: z.string(),
      notes: z.string(),
      actionItems: z.array(
        z.object({
          id: z.string(),
          text: z.string(),
          taskId: z.string().nullable(),
          createdAt: z.iso.datetime(),
        }),
      ),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
    }),
  ),
  opportunities: z.object({
    posted: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        kind: z.string(),
        link: z.string(),
        closingDate: z.string(),
        createdAt: z.iso.datetime(),
      }),
    ),
    saved: z.array(
      z.object({
        opportunityId: z.string(),
        title: z.string(),
        kind: z.string(),
        link: z.string(),
        savedAt: z.iso.datetime(),
      }),
    ),
  }),
  feedback: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      body: z.string(),
      page: z.string(),
      appVersion: z.string(),
      status: z.string(),
      reply: z.string().nullable(),
      repliedAt: z.iso.datetime().nullable(),
      shareNameWithMaintainers: z.boolean(),
      passedToMaintainersAt: z.iso.datetime().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  notifications: z.array(
    z.object({
      id: z.string(),
      category: z.enum(['task', 'event-reminder', 'feedback']),
      kind: z.string(),
      referenceId: z.string(),
      by: z.string().nullable(),
      read: z.boolean(),
      createdAt: z.iso.datetime(),
    }),
  ),
  mailPreferences: z.object({
    disabledKinds: z.array(z.string()),
    digestSchedule: z
      .object({
        zone: z.string(),
        dueAt: z.iso.datetime(),
        lastWeek: z.string().nullable(),
      })
      .nullable(),
  }),
  connector: z.object({
    connected: z.boolean(),
    approvalCount: z.int().nonnegative(),
    lastUsedAt: z.iso.datetime().nullable(),
  }),
});
export type MemberDataExport = z.infer<typeof memberDataExportSchema>;

/**
 * Structured JSON export of shared chapter content for a chapter lead (AC3).
 * Explicitly excludes all private member data: focus sessions, private goals, 1:1s, growth
 * records, member emails, pending invitation emails, Slack webhooks, feedback, and partner
 * personal contact PII.
 */
export const chapterContentExportSchema = z.strictObject({
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  chapter: z.strictObject({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    settings: z.strictObject({
      name: z.string(),
      timeZone: z.string(),
      weekStart: z.string(),
      currency: z.string(),
      budgetLimitMinor: z.int().nullable(),
      accent: z.string(),
      leaderboard: z.string(),
      xpSmall: z.int(),
      xpMedium: z.int(),
      xpLarge: z.int(),
    }),
  }),
  teams: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      purpose: z.string(),
      coordinatorName: z.string().nullable(),
      memberNames: z.array(z.string()),
      createdAt: z.iso.datetime(),
    }),
  ),
  members: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      role: z.string(),
      status: z.string(),
      joinedAt: z.iso.datetime(),
    }),
  ),
  onboardingSteps: z.array(
    z.strictObject({
      id: z.string(),
      kind: z.string(),
      title: z.string(),
      enabled: z.boolean(),
      position: z.int(),
      playbookId: z.string().nullable(),
    }),
  ),
  tasks: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      why: z.string(),
      done: z.string(),
      size: z.string(),
      state: z.string(),
      due: z.string().nullable(),
      example: z.boolean(),
      team: z.string().nullable(),
      playbook: z.string().nullable(),
      holder: z.string().nullable(),
      suggestedBy: z.string().nullable(),
      publishedBy: z.string().nullable(),
      createdAt: z.iso.datetime(),
      publishedAt: z.iso.datetime().nullable(),
      comments: z.array(
        z.strictObject({
          id: z.string(),
          author: z.string(),
          body: z.string(),
          viaClaude: z.boolean(),
          createdAt: z.iso.datetime(),
          editedAt: z.iso.datetime().nullable(),
        }),
      ),
      submissions: z.array(
        z.strictObject({
          id: z.string(),
          author: z.string(),
          note: z.string(),
          links: z.array(z.string()),
          viaClaude: z.boolean(),
          createdAt: z.iso.datetime(),
        }),
      ),
    }),
  ),
  templates: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      why: z.string(),
      done: z.string(),
      size: z.string(),
      team: z.string().nullable(),
      playbook: z.string().nullable(),
      createdBy: z.string().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  playbooks: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      category: z.string(),
      purpose: z.string(),
      body: z.string(),
      owner: z.string().nullable(),
      version: z.int(),
      reviewedAt: z.iso.datetime().nullable(),
      createdAt: z.iso.datetime(),
      versions: z.array(
        z.strictObject({
          version: z.int(),
          title: z.string(),
          category: z.string(),
          purpose: z.string(),
          body: z.string(),
          publishedBy: z.string().nullable(),
          publishedAt: z.iso.datetime().nullable(),
          restoredFrom: z.int().nullable(),
        }),
      ),
    }),
  ),
  events: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      location: z.string(),
      audience: z.string(),
      owner: z.string(),
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      publishedAt: z.iso.datetime(),
      capacity: z.int(),
      importedAttendance: z.int().nullable(),
      importedSignups: z.int().nullable(),
      crewRoles: z.array(
        z.strictObject({
          name: z.string(),
          holder: z.string().nullable(),
        }),
      ),
      wrap: z
        .strictObject({
          attended: z.int(),
          worked: z.string(),
          change: z.string(),
          publishedAt: z.iso.datetime(),
        })
        .nullable(),
    }),
  ),
  feed: z.array(
    z.strictObject({
      id: z.string(),
      kind: z.string(),
      author: z.string(),
      title: z.string(),
      body: z.string(),
      publishedAt: z.iso.datetime(),
      cheers: z.int().nonnegative(),
      comments: z.array(
        z.strictObject({
          author: z.string(),
          body: z.string(),
          createdAt: z.iso.datetime(),
        }),
      ),
    }),
  ),
  fileLinks: z.array(
    z.strictObject({
      id: z.string(),
      targetKind: z.string(),
      targetId: z.string(),
      url: z.string(),
      title: z.string(),
      addedBy: z.string().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  opportunities: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      kind: z.string(),
      link: z.string(),
      closingDate: z.string(),
      postedBy: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
  perks: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      what: z.string(),
      role: z.string().nullable(),
      xp: z.int().nullable(),
      createdBy: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
  seasons: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      firstDay: z.string(),
      lastDay: z.string(),
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      createdAt: z.iso.datetime(),
    }),
  ),
  history: z.array(
    z.strictObject({
      id: z.string(),
      by: z.string(),
      at: z.iso.datetime(),
      kind: z.string(),
    }),
  ),
});
export type ChapterContentExport = z.infer<typeof chapterContentExportSchema>;
