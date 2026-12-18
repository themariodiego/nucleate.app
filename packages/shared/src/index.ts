import { chapterSlugSchema, emailSchema } from './chapter';
import { roles } from './permissions';
import { ownProfileSchema } from './profile';
import { accents } from './settings';
import { z } from './zod';

export { isAppName, longestAppName, plainPunctuation } from './app-name';
export {
  chapterContentsSchema,
  chapterNameMost,
  chapterRefusalSchema,
  chapterStartSchema,
  refusalOf,
  type ChapterContents,
  type ChapterRefusal,
  type ChapterRefused,
  type ChapterStart,
} from './chapter';
export * from './playbooks';
export { doorCodeSymbols, isDoorCode } from './door-code';
export {
  apiHeaders,
  fileHeaders,
  forbidsChange,
  notIndexed,
  pageHeaders,
  pwaFileHeaders,
} from './headers';
export {
  invitationOpenedSchema,
  inviteRefusedSchema,
  inviteSchema,
  mostInvitedAtOnce,
  pendingInvitationsSchema,
  type InvitationOpened,
  type Invite,
  type InviteRefused,
  type PendingInvitations,
} from './invitation';
export {
  awaitingNameSchema,
  removeAwaitingNameSchema,
  isFoundBy,
  leavesNoLead,
  memberChangeRefusedSchema,
  memberChangeSchema,
  peopleSchema,
  searchKey,
  type MemberChange,
  type People,
} from './people';
export {
  activitySchema,
  commentDraftSchema,
  commentEntrySchema,
  commentSchema,
  eventEntrySchema,
  mentionsIn,
  piecesOf,
  whyNotAComment,
  type Activity,
  type ActivityEntry,
  type Comment,
  type CommentDraft,
  type CommentEntry,
  type EventEntry,
} from './comments';
export {
  can,
  roles,
  whoMay,
  type Action,
  type AuthorAction,
  type CommentSubject,
  type MemberAction,
  type OneOnOneAction,
  type OneOnOneSubject,
  type PartnersAction,
  type PartnersSubject,
  type RecordAction,
  type RecordSubject,
  type ReviewAction,
  type ReviewSubject,
  type Role,
  type RoleAction,
  type TeamAction,
  type TeamSubject,
  type XpSubject,
} from './permissions';
export {
  addToTeamSchema,
  coordinatorSchema,
  idInChapterSchema,
  joinAnswerSchema,
  newTeamSchema,
  teamLimits,
  teamNameKey,
  teamRefusedSchema,
  teamsSchema,
  type NewTeam,
  type Team,
  type TeamPerson,
  type TeamRefusal,
  type TeamRefused,
  type Teams,
} from './teams';
export {
  accents,
  leaderboards,
  settingNames,
  settingsChangeSchema,
  startingSettings,
  weekDays,
  xpInOrderSchema,
  xpLimits,
  type Accent,
  type SettingName,
  type Settings,
  type SettingsChange,
} from './settings';
export type * from './settings-history';
export type * from './privacy-data';
export {
  assignSchema,
  boardFilterSchema,
  boardStates,
  canBecome,
  canBeWritten,
  giveBackSchema,
  heldStates,
  httpsLinkSchema,
  isHeld,
  isOffBoard,
  isOnBoard,
  liveEvents,
  membershipEndedReason,
  mostHeld,
  neededToPublish,
  newTaskSchema,
  newTemplateSchema,
  noFilter,
  notificationKinds,
  notificationSchema,
  notificationsSchema,
  notificationOpenedSchema,
  notificationReadSchema,
  type NotificationTarget,
  passesFilter,
  reviewerOf,
  sendBackSchema,
  shownMemberSchema,
  submissionSchema,
  submitSchema,
  taskChangeSchema,
  taskEventKinds,
  taskMoves,
  offBoardStates,
  taskLimits,
  taskRefusedSchema,
  taskSchema,
  taskSizes,
  taskStates,
  tasksSchema,
  templateOf,
  templateRefusedSchema,
  templateSchema,
  type Assign,
  type BoardFilter,
  type BoardState,
  type GiveBack,
  type HeldState,
  type NewTask,
  type NewTemplate,
  type Notification,
  type NotificationKind,
  type Notifications,
  type OffBoardState,
  type SendBack,
  type ShownMember,
  type Submission,
  type Submit,
  type Task,
  type TaskChange,
  type TaskEventKind,
  type TaskMove,
  type TaskRefused,
  type TaskSize,
  type TaskState,
  type Tasks,
  type Template,
  type TemplateRefused,
} from './tasks';
export {
  addDays,
  dateIn,
  dayOf,
  dayOfDate,
  dayWithYear,
  deviceTimeZone,
  firstInstantOfDate,
  startOfWeek,
  isTimeZone,
  momentOf,
  timeOfDay,
  timeZoneLabel,
  timeZoneNamed,
  timeZoneOrDevice,
  timeZones,
  weekdayOf,
  weekOf,
  dayWithoutYear,
} from './dates';
export { answerBy, askAt, dueSoonDay, nudgeRules, snoozedUntil } from './nudges';
export {
  cheerSchema,
  cheersSchema,
  feedCommentSchema,
  feedCommentsSchema,
  onboardingXp,
  eventCrewXp,
  awardSchema,
  fastReviewHours,
  fastReviewXp,
  feedItemSchema,
  feedCursorSchema,
  publicationSchema,
  type Publication,
  feedSchema,
  feedPageSchema,
  isFastReview,
  rankedXpKinds,
  xpKinds,
  type Award,
  type Feed,
  type FeedPage,
  type FeedItem,
  type XpKind,
} from './xp';
export {
  memberStatuses,
  ownProfileSchema,
  personSchema,
  photoLimits,
  profileLimits,
  profileSchema,
  skillsFrom,
  type OwnProfile,
  type Person,
  type Profile,
} from './profile';

const chapterSchema = z.object({ slug: chapterSlugSchema, name: z.string() });

/** Chapters by short name and name, from the directory alone: the demo chapters, as the demo route lists them, and a person's own in `sessionSchema`. */
export const chapterListSchema = z.array(chapterSchema);
export type ChapterList = z.infer<typeof chapterListSchema>;

const memberSchema = z.object({ name: z.string(), role: z.enum(roles) });

/** One chapter with the people in its store, as the demo roster route answers. */
export const rosterSchema = chapterSchema.extend({ members: z.array(memberSchema) });
export type Roster = z.infer<typeof rosterSchema>;

/** What a signed-in person is told before any chapter is opened: the chapters they belong to. */
export const sessionSchema = z.object({ chapters: chapterListSchema });
export type Session = z.infer<typeof sessionSchema>;

/**
 * Who the signed-in person is in one chapter, with their profile there, from that chapter's store,
 * and the accent the chapter's screens are drawn in.
 */
export const meSchema = z.object({
  chapter: chapterSchema.extend({ accent: z.enum(accents) }),
  member: ownProfileSchema,
});
export type Me = z.infer<typeof meSchema>;

/** The people of the demo data, chapter by chapter, as the demo page offers them. Each has the name they are signed in by, such as `alpha.lead`. */
export const demoPeopleSchema = z.array(
  chapterSchema.extend({ people: z.array(memberSchema.extend({ person: z.string() })) }),
);
export type DemoPeople = z.infer<typeof demoPeopleSchema>;

/** What the connector's `who_am_i` tool answers: the member's name and their chapter's, and nothing else. */
export const whoAmISchema = z.object({ name: z.string(), chapter: z.string() });
export type WhoAmI = z.infer<typeof whoAmISchema>;

/**
 * Where the browser goes next, when the consent screen has nothing to show or the member has
 * answered: an address of the web, and never one that a browser would run as a script.
 */
export const consentAnswerSchema = z.object({ continueAt: z.url({ protocol: /^https?$/ }) });
export type ConsentAnswer = z.infer<typeof consentAnswerSchema>;

/**
 * The two places a member's access can be sent to: Claude's own apps on the web, and an app on
 * the member's own device. The screen says which in words; an address would tell a member nothing.
 */
export const destinations = ['claude', 'this-device'] as const;

/**
 * The OAuth scopes the Claude connector grants:
 * - `identity`: who the member is (`who_am_i`)
 * - `chapter:read`: read-only chapter context (tasks, playbooks, upcoming events)
 * - `tasks:write`: preview-then-confirm task actions (claim, comment, submit)
 */
export const connectorScopes = ['identity', 'chapter:read', 'tasks:write'] as const;
export type ConnectorScope = (typeof connectorScopes)[number];

/**
 * What the consent screen is told of a request to connect: where the access of the app that asks
 * would be sent; who the member is, in which chapter; the normalized scopes asked for; and the
 * handle that the member's answer is sent back with. Or, for a request that cannot be shown and
 * whose client must be told so, where to send the browser on.
 *
 * Of what the app says of itself when it registers, one thing is here: the address the browser
 * is sent on to, which is one that may be sent access and which no screen draws. Nothing else is,
 * and its name least of all: it is a stranger's words, which nobody has checked. The Worker hands
 * none out, and one that arrived all the same is not read.
 */
export const consentSchema = z.union([
  z.object({
    client: z.object({ sendsTo: z.enum(destinations) }),
    chapter: chapterSchema,
    member: memberSchema,
    scopes: z.array(z.enum(connectorScopes)).min(1),
    handle: z.string(),
  }),
  consentAnswerSchema,
]);
export type Consent = z.infer<typeof consentSchema>;

/** The member's answer on the consent screen. */
export const consentDecisionSchema = z.object({
  handle: z.string().min(1).max(256),
  allow: z.boolean(),
});
export type ConsentDecision = z.infer<typeof consentDecisionSchema>;

/** What asking for a sign-in link sends: an email address, read without its capitals and outer spaces. */
export const signInRequestSchema = z.object({ email: emailSchema() });

/** What opening a sign-in link sends: the link's token, 64 hex digits. */
export const signInLinkSchema = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) });

/** What the local app's time helper is told: whose sign-in links grow older, and by how many minutes. */
export const minutesPassSchema = signInRequestSchema.extend({ minutes: z.number().positive() });

/** What the local app's other time helper is told (story 3.7): how many days pass in a chapter; nought wakes its store once more. */
export const daysPassSchema = z.object({ days: z.number().int().min(0).max(366) });

/** The emails waiting in the local outbox for one address, newest first, as the demo outbox route answers. */
export const outboxSchema = z.array(z.object({ to: z.string(), link: z.string() }));
export type Outbox = z.infer<typeof outboxSchema>;

/**
 * The demo inbox, as its route answers a browser that has typed the demo door's code (answer A20):
 * the emails the preview would have sent to demo addresses in the last fifteen minutes, newest
 * first. A link is an address inside the app, token and all, and never one of another site.
 */
export * from './mail';
import {
  maintainerFeedbackEmailSchema,
  notificationEmailSchema,
  releaseNotesEmailSchema,
} from './mail';
export const demoInboxSchema = z.array(
  z.union([
    notificationEmailSchema,
    maintainerFeedbackEmailSchema,
    releaseNotesEmailSchema,
    z.object({
      to: z.string(),
      kind: z.enum(['sign-in', 'invitation']),
      link: z.string().regex(/^\/(sign-in|invitation)#[0-9a-f]{64}$/),
      sentAt: z.iso.datetime(),
    }),
  ]),
);
export type DemoInbox = z.infer<typeof demoInboxSchema>;
export {
  onboardingReport,
  checklistChange,
  stepTitle,
  type ChecklistChange,
  type OnboardingReport,
  onboardingSchema,
  stepKinds,
  type Onboarding,
  type StepKind,
} from './onboarding';
export * from './proposals';
// Focus sessions (story 7.1) load with their screens: values come from `@nucleate/shared/focus`.
export type * from './focus';
export type * from './event-planning';
export {
  eventsSchema,
  scheduledEventSchema,
  signupChangeSchema,
  eventDetailSchema,
  type EventDetail,
  type Events,
  type ScheduledEvent,
} from './events';

export type { Crew, CrewChange } from './crew';
// Season goals (story 9.2), 1:1s (story 9.3), opportunities (story 9.4), app feedback (story 10.1), chapter health (story 10.3), and partners (story 10.4) load with their screens:
// runtime values come from `@nucleate/shared/goals`, `@nucleate/shared/one-on-ones`, `@nucleate/shared/opportunities`, `@nucleate/shared/feedback`, `@nucleate/shared/health`, `@nucleate/shared/partners`, and `@nucleate/shared/partners-csv`.
export type * from './goals';
export type * from './one-on-ones';
export type * from './opportunities';
export type * from './feedback';
export type * from './health';
export type * from './partners';
export type * from './partners-csv';
export type * from './connector';
export type * from './slack';
export type * from './file-links';
export type * from './imports';
export type * from './releases';
export type * from './search';
