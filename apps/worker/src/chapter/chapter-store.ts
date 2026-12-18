import {
  can,
  isOnBoard,
  leavesNoLead,
  liveEvents,
  membershipEndedReason,
  offBoardStates,
  startingSettings,
  type Accent,
  type Activity,
  type memberStatuses,
  type ChapterContents,
  type ChapterHealth,
  type ChecklistChange,
  type CrewChange,
  type Feed,
  type FeedPage,
  type Publication,
  type GuideContent,
  type GuideChange,
  type InviteRefused,
  type MemberChange,
  type NewProposal,
  type NewTask,
  type NewTemplate,
  type Submit,
  type Notifications,
  type MailKind,
  type OwnProfile,
  type Person,
  type Profile,
  type Role,
  type RoleAction,
  type Settings,
  type SettingsChange,
  type SettingsChanged,
  type SettingsRefused,
  type TaskChange,
  type TaskState,
  type Tasks,
  type Teams,
  type WhoAmI,
} from '@nucleate/shared';
import type { FileLinkTargetKind, NewFileLink, UpdateFileLink } from '@nucleate/shared/file-links';
import { DurableObject } from 'cloudflare:workers';
import { and, count, desc, eq, sql, isNotNull, ne, notInArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import migrations from '../../migrations/chapter/migrations';
import { clock } from '../clock';
import {
  acknowledgeMailPreference,
  requestMailPreference,
} from '../directory/mail-preference-intents';
import { openDirectory } from '../directory/directory';
import { chapters as directoryChapters } from '../directory/schema';
import { askerHeader } from './doors';
import {
  activityFor,
  addComment,
  changeComment,
  deleteComment,
  type CommentAnswer,
} from './comments';
import {
  commitMembersImport,
  eventsImportFingerprint,
  importContextFor,
  importPastEvents,
  membersImportFingerprint,
  previewMembersImport,
  rollbackMembersImport,
  type CommitMembersImportResult,
  type MemberImportCandidate,
} from './imports';
import { changed, isActive, seen, seenColumns } from './members';
import {
  attachFileLink,
  clearFileLinkAuthor,
  fileLinksFor,
  removeFileLink,
  renameFileLink,
  type FileLinksAnswer,
} from './file-links';
import { preferences, setPreference, deliver, pendingMail } from './mail';
import { currentEventReminder, expireEventReminders, remindAboutEvents } from './event-reminders';
import { needsDigestSchedule, scheduleDigests } from './digest';
import { connectionDates } from '../connector/records';
import {
  checklist,
  manageOnboarding,
  reconcileConnection,
  tickCustom,
  stepDone,
} from './onboarding';
import {
  createGuide,
  publishedGuides,
  reviseGuide,
  suggest,
  suggestionsFor,
  versionsOf,
} from './playbooks';
import { notificationsFor } from './notifications';
import { daysPass, nudgePass, snoozeTask, stillOnIt, type Nudged } from './nudges';
import {
  deleteMemberOwnAccount,
  exportChapterContent,
  exportMemberChapterData,
  type ChapterMeta,
  type MemberChapterExport,
} from './privacy-data';
import {
  auditLog,
  feedFeedback,
  comments,
  focusSessions,
  importRequests,
  invitations,
  joinRequests,
  members,
  memberRoleHistory,
  notifications,
  mailQueue,
  mailOff,
  mailPreferenceRevisions,
  digestSchedule,
  onboardingProgress,
  onboardingSteps,
  photos,
  playbooks,
  playbookSuggestions,
  publications,
  eventReminders,
  proposals,
  proposalComments,
  events,
  eventRoles,
  eventAttendance,
  eventWraps,
  eventBudgetLines,
  eventTasks,
  signups,
  settings,
  submissions,
  taskEvents,
  tasks,
  teamMembers,
  teams,
  templates,
  weeklyGoals,
  rankChoices,
  perkRequests,
  perks,
  goals,
  goalTasks,
  oneOnOneActionItems,
  oneOnOnes,
  opportunities,
  opportunitySaves,
  feedback,
  feedbackNotifications,
  fileLinks,
  partnerContactLogs,
  partnerContacts,
  partnerReminders,
  partnerRequests,
  partners,
  recordEntries,
  recordShares,
  releaseNoteOptIns,
  releaseNoteSends,
  seasons,
  slackConfig,
  slackPosts,
  xpLedger,
} from './schema';
import {
  releasePreferenceFor,
  releasePreviewFor,
  releasesFor,
  rollbackReleaseSend,
  sendReleaseNotes,
  setReleasePreference,
  type PreparedReleaseSend,
} from './releases';
import type {
  ReleaseEmailPreview,
  ReleasePreference,
  ReleaseRefusal,
  ReleasesList,
} from '@nucleate/shared/releases';
import { accentOf, changeSettings, nameKept, settingsWithHistory } from './settings';
import { searchChapter } from './search';
import {
  enqueueSlackTest,
  enqueueSlackUpdate,
  markSlackDelivered,
  markSlackOutcomeFailed,
  pendingSlackPost,
  saveSlackConfig,
  slackConfigFor,
  slackPostById,
} from './slack';
import { slackAdapterFor } from '../slack/adapter';
import type {
  SlackConfigChange,
  SlackConfigResponse,
  SlackRefused,
  SlackTestResponse,
} from '@nucleate/shared/slack';
import { startingRows } from './starting-content';
import { deleteTemplate, saveTemplate, type TemplateAnswer } from './templates';
import { awardsFor, correctXp, historyFor } from './xp';
import {
  feedbackFor,
  feedbackSubject,
  openFeedbackNotice,
  unreadFeedbackCount,
  type FeedbackAction,
} from './feedback';
import { eventCrew, releaseFutureRoles } from './crew';
import { eventsFor, eventFor, setSignup, leaveFutureEvents } from './events';
import type { CreateDraft, Decision, EditDraft, EndFocus, StartFocus } from '@nucleate/shared';
import type { GoalRefusal, NewGoal, UpdateGoal } from '@nucleate/shared/goals';
import type { FeedbackRefusal, HandleFeedback, NewFeedback } from '@nucleate/shared/feedback';
import type { NewOpportunity, OpportunityRefusal } from '@nucleate/shared/opportunities';
import type {
  AddPartnerContact,
  AddPartnerContactLog,
  ImportPartners,
  NewPartner,
  PartnerChange,
} from '@nucleate/shared/partners';
import type { XpCorrection } from '@nucleate/shared/xp-history';
import type { NewPerk, PerkRefusal } from '@nucleate/shared/perks';
import type { NewSeason, SeasonRefusal } from '@nucleate/shared/rank';
import type { RecordEntryChange } from '@nucleate/shared/record';
import {
  planningList,
  reviewFor,
  draftFor,
  decide,
  createDraft,
  editDraft,
  type Desk,
} from './event-planning';
import { proposalsFor, proposalFor, submitProposal } from './proposals';
import { endFocus, focusFor, moveFocus, sessionMinutesPass, startFocus } from './focus';
import { progressFor } from './progress';
import type {
  ActionItemToTask,
  NewOneOnOne,
  NewOneOnOneActionItem,
  OneOnOneChange,
} from '@nucleate/shared/one-on-ones';
import {
  addOneOnOneActionItem,
  OneOnOneRollback,
  removeOneOnOneActionItem,
  turnActionItemIntoTask,
} from './one-on-one-actions';
import {
  oneOnOneDetailFor,
  oneOnOnesFor,
  planOneOnOne,
  removeOneOnOnesOfMember,
  updateOneOnOne,
} from './one-on-ones';
import { askForPerk, confirmPerk, listPerk, perksFor } from './perks';
import {
  clearMemberGoals,
  createGoal,
  deleteGoal,
  goalsFor,
  linkGoalTask,
  unlinkGoalTask,
  updateGoal,
} from './goals';
import {
  confirmMaintainerFeedbackDelivered,
  deliverMaintainerFeedback,
  handleFeedback,
  leadFeedbackFor,
  openFeedbackStatusNotice,
  ownFeedbackFor,
  passFeedbackToMaintainers,
  pendingMaintainerFeedbackFor,
  pendingMaintainerFeedbackIds,
  sendFeedback,
  unreadFeedbackStatusCount,
  type MaintainerFeedbackDeliveryOutcome,
} from './app-feedback';
import { chapterHealthFor } from './health';
import { opportunitiesFor, postOpportunity, setOpportunitySaved } from './opportunities';
import {
  addPartnerContact,
  addPartnerContactLog,
  createPartner,
  deletePartnerContact,
  isOnPartnershipsTeam,
  partnerDetailFor,
  partnersListFor,
  unassignPartnersOfMember,
  updatePartner,
} from './partners';
import { importPartners } from './partners-import';
import {
  expirePartnerReminders,
  openPartnerReminder,
  remindAboutPartners,
  unreadPartnerReminderCount,
} from './partner-reminders';
import { chooseRank, keepMemberOffRank, rankFor } from './rank';
import { ownRecordFor, setRecordShare, sharedRecordFor, updateRecordEntry } from './record';
import { endSeason, startSeason } from './seasons';
import { homeFor } from './home';
import { setGoal, weekFor } from './week';
import { nextRunsOut, relisting, workingNow } from './working';
import { feedFor, publicationFor } from './feed';
import {
  approveTask,
  assignTask,
  changeTask,
  claimTask,
  giveBackTask,
  sendBackTask,
  startTask,
  submitTask,
  tasksFor,
  writeDemoTask,
  writeFinishedDemoTask,
  type FinishedDemoTask,
  type DemoTask,
  type TaskAnswer,
} from './tasks';
import {
  changeTeams,
  teamsFor,
  writeDemoTeams,
  type DemoTeam,
  type TeamAnswer,
  type TeamChange,
} from './teams';

const open = (storage: DurableObjectStorage) => drizzle(storage, { casing: 'snake_case' });
export type Transaction = Parameters<Parameters<ReturnType<typeof open>['transaction']>[0]>[0];

/** This user as a member here who can open the chapter: neither paused nor removed. */
const activeMember = (userId: string) => and(eq(members.userId, userId), isActive);

function writeStartingContent(tx: Transaction, rows: ReturnType<typeof startingRows>): void {
  tx.insert(playbooks).values(rows.playbooks).run();
  tx.insert(onboardingSteps).values(rows.onboardingSteps).run();
  tx.insert(tasks).values(rows.tasks).run();
  tx.insert(templates).values(rows.templates).run();
}

/** Whether a store has been started: it holds a playbook, a member or an invitation. */
const holdsAnything = (tx: Transaction) =>
  [playbooks, members, invitations].some((table) => tx.select().from(table).get());

/** The ids of what a demo chapter starts with, which every reset gives again. */
const demoId = (kind: string, at: number) => `demo-${kind}-${at + 1}`;

/** A demo chapter's mark that no route can take away so far: the playbook that a reset wrote. */
const holdsTheDemoPlaybook = (tx: Transaction) =>
  tx
    .select()
    .from(playbooks)
    .where(eq(playbooks.id, demoId('playbook', 0)))
    .get() !== undefined;

function empty(tx: Transaction): void {
  // What names a task first, then a task and a template, which name a team, a playbook and
  // members; then a team and what names it, and the history: they point at its members.
  const people = [auditLog, joinRequests, teamMembers, teams, photos, members, invitations];
  const everything = [
    releaseNoteSends,
    releaseNoteOptIns,
    importRequests,
    fileLinks,
    feedbackNotifications,
    partnerRequests,
    partnerReminders,
    partnerContactLogs,
    partnerContacts,
    slackPosts,
    slackConfig,
    partners,
    feedback,
    opportunitySaves,
    opportunities,
    oneOnOneActionItems,
    oneOnOnes,
    goalTasks,
    goals,
    recordShares,
    recordEntries,
    memberRoleHistory,
    perkRequests,
    perks,
    seasons,
    rankChoices,
    weeklyGoals,
    focusSessions,
    onboardingProgress,
    onboardingSteps,
    feedFeedback,
    eventAttendance,
    eventWraps,
    xpLedger,
    eventRoles,
    eventBudgetLines,
    eventTasks,
    eventReminders,
    proposalComments,
    proposals,
    signups,
    events,
    publications,
    mailQueue,
    mailOff,
    mailPreferenceRevisions,
    digestSchedule,
    notifications,
    submissions,
    taskEvents,
    comments,
    tasks,
    templates,
  ];
  for (const table of [...everything, playbooks, ...people, settings]) {
    tx.delete(table).run();
  }
}

function earliest(...times: (Date | undefined)[]) {
  return times.reduce<Date | undefined>(
    (first, at) => (at && (!first || at < first) ? at : first),
    undefined,
  );
}

/** Where a store keeps the moment it waits for, at which a listed session's time is up (story 7.3). */
const runsOutKey = 'working.runsOut';
const maintainerFeedbackRetryPrefix = 'feedback.maintainerRetry:';
const maintainerFeedbackRetryKey = (id: string) => `${maintainerFeedbackRetryPrefix}${id}`;
const maxMaintainerFeedbackAttempts = 6;
interface MaintainerFeedbackRetry {
  attempts: number;
  retryAt: number;
}

/** One chapter's data and its open browser tabs. Code running for another chapter holds no handle to it. */
export class ChapterStore extends DurableObject<Env> {
  readonly #db;
  // Undefined until a committed pass, null when no event reminder or expiry is scheduled.
  #eventWake: Date | null | undefined;
  #partnerWake: Date | null | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#db = open(ctx.storage);
    // The runtime answers heartbeats itself, so they never wake a sleeping chapter.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      await migrate(this.#db, migrations);
      const alarm = await ctx.storage.getAlarm();
      const now = clock.now();
      if (alarm !== null) {
        // A chapter upgraded from task nudges can already have an alarm but no weekly schedules.
        // Preserve an earlier outstanding wake, including a retry of a delivery already queued.
        const { digest, event, partner } = this.#withNotices(now, (tx) => ({
          digest: needsDigestSchedule(tx) ? scheduleDigests(tx, now) : undefined,
          event: remindAboutEvents(tx, now),
          partner: remindAboutPartners(tx, now),
        }));
        this.#eventWake = event ?? null;
        this.#partnerWake = partner ?? null;
        const wake = this.#nextWake(earliest(digest, event, partner), now);
        if (wake && wake.getTime() < alarm) await ctx.storage.setAlarm(wake);
      } else if (this.#holdsTasks() || this.#db.select({ id: members.id }).from(members).get()) {
        await this.#woken(this.#withNotices(now, (tx) => this.#pass(tx, now)));
      }
    });
  }

  /** Whether anybody is working on a task here: what the nudges are about. */
  #holdsTasks(): boolean {
    const held = and(eq(tasks.state, 'in progress'), isNotNull(tasks.holderId));
    return this.#db.select({ id: tasks.id }).from(tasks).where(held).get() !== undefined;
  }

  /**
   * Starts the chapter: what every chapter starts with, its settings under its name and in the
   * currency of its home country (answer A50), and its first lead invited. Once only: a chapter
   * that holds a playbook, a member or an invitation is not started again and answers nothing, so
   * whoever starts chapters can never write into one that exists. The answer names this start: it
   * is what `abandon` asks for.
   */
  start(
    lead: string,
    { name, currency }: Pick<Settings, 'name' | 'currency'>,
    now: Date,
  ): string | undefined {
    return this.#db.transaction((tx) => {
      if (holdsAnything(tx)) return undefined;
      writeStartingContent(tx, startingRows(now));
      tx.insert(settings)
        .values({ id: 'chapter', ...startingSettings, name, currency, updatedAt: now })
        .run();
      const first = { id: crypto.randomUUID(), email: lead, role: 'lead' as const, createdAt: now };
      tx.insert(invitations).values(first).run();
      return first.id;
    });
  }

  /**
   * Takes back a start that did not come to exist in the directory, named as `start` answered it.
   * It empties the store only while that start's invitation is the one thing anybody has added:
   * nobody has joined and nobody else is invited. So it cannot empty a chapter that is waiting
   * for its lead for a caller who did not start it.
   */
  abandon(start: string): boolean {
    return this.#db.transaction((tx) => {
      const [waiting, ...others] = tx.select().from(invitations).all();
      if (waiting?.id !== start || others.length > 0 || tx.select().from(members).get())
        return false;
      empty(tx);
      return true;
    });
  }

  /**
   * Makes the person an invitation was for a member, with the role they were invited to. The
   * invitation is named as the directory's row names it, and must be this address's: a link to an
   * invitation that was cancelled lets nobody in, also once the address is invited again. Only a
   * row of the directory from before it kept the name (story 2.2) has none, and is found by the
   * address alone. Asked again for somebody who has joined, it changes nothing, and nobody joins
   * without an invitation. The invitation's email becomes the member's, and their name is empty
   * until they say it, on their first sign-in (story 2.4). Somebody who was removed and is invited
   * again comes back under the same row, with their name and the role of the new invitation. A
   * paused member does not: they join nothing, and their invitation stays where it was.
   */
  async join(
    { userId, email, invitationId }: { userId: string; email: string; invitationId: string | null },
    now: Date,
  ): Promise<boolean> {
    const joined = this.#db.transaction((tx) => {
      const before = tx.select().from(members).where(eq(members.userId, userId)).get();
      if (before?.status === 'active') return true;
      // A paused member comes back when a lead resumes them, and by no invitation.
      if (before?.status === 'paused') return false;
      const theirs = eq(invitations.email, email);
      const named = invitationId ? and(theirs, eq(invitations.id, invitationId)) : theirs;
      const invited = tx.delete(invitations).where(named).returning().get();
      if (!invited) return false;
      if (before) {
        const back = {
          status: 'active' as const,
          role: invited.role,
          email,
          updatedAt: now,
          redemptionRef: invited.id,
        };
        tx.update(members).set(back).where(eq(members.id, before.id)).run();
        // Keep previously removed members off Rank until they explicitly opt back in (Epic 8 M1).
        keepMemberOffRank(tx, before.id);
        return true;
      }
      const member = {
        id: crypto.randomUUID(),
        redemptionRef: invited.id,
        userId,
        name: '',
        email,
        role: invited.role,
      };
      tx.insert(members)
        .values({ ...member, createdAt: now })
        .run();
      return true;
    });
    if (joined) await this.#woken(this.#withNotices(now, (tx) => this.#pass(tx, now)));
    return joined;
  }

  /** Whether this user is a member here who may do the thing asked: the one permissions function decides. */
  #may(tx: Transaction, userId: string, action: RoleAction, expected?: string): boolean {
    const member = this.#actor(tx, userId);
    return (
      member !== undefined &&
      (expected === undefined || member.id === expected) &&
      can(member, action)
    );
  }

  /** This user as a member here, who asks for something: the one reading of who asks. */
  #actor(tx: Transaction, userId: string) {
    return tx.select().from(members).where(activeMember(userId)).get();
  }

  /**
   * Invites people, each with a role, for a member who may: all of them or nobody. An address is
   * refused whose owner is a member here already, paused or not (`userId` is who the directory knows it as, and
   * the caller says so for every address, also when that is nobody), that is invited here already
   * or stands twice in the list, or that the caller found `barred`; every refused address is
   * named, in the order asked, and then nothing is written. Nothing at all for an actor who may not.
   */
  invite(
    actor: string,
    people: { email: string; role: Role; userId: string | undefined }[],
    now: Date,
    barred: InviteRefused['refused'] = [],
    expected?: string,
  ):
    | { invited: (typeof invitations.$inferSelect)[]; auditIds: string[] }
    | InviteRefused
    | undefined {
    return this.#db.transaction((tx) => {
      const lead = this.#actor(tx, actor);
      if (!lead || (expected !== undefined && lead.id !== expected) || !can(lead, 'invite'))
        return undefined;
      const [here, waiting] = [
        tx.select().from(members).where(ne(members.status, 'removed')).all(),
        tx.select().from(invitations).all(),
      ];
      const refused = people.flatMap(({ email, userId }, at) => {
        const found = barred.find((refusal) => refusal.email === email);
        if (found) return [found];
        if (here.some((member) => member.userId === userId))
          return [{ email, reason: 'member' as const }];
        const twice = people.findIndex((person) => person.email === email) < at;
        const invited = twice || waiting.some((before) => before.email === email);
        return invited ? [{ email, reason: 'invited' as const }] : [];
      });
      if (refused.length > 0) return { refused };
      const invited = people.map(({ email, role }) => ({
        id: crypto.randomUUID(),
        email,
        role,
        createdAt: now,
      }));
      // One row to a statement: a statement binds at most 100 values.
      for (const row of invited) tx.insert(invitations).values(row).run();
      // Record invitation audit rows by role and count only — never the invited email address (answer A30).
      const byRole = new Map<Role, number>();
      for (const { role } of invited) byRole.set(role, (byRole.get(role) ?? 0) + 1);
      const auditIds: string[] = [];
      for (const [role, count] of byRole) {
        const auditId = crypto.randomUUID();
        auditIds.push(auditId);
        tx.insert(auditLog)
          .values({
            id: auditId,
            memberId: lead.id,
            kind: 'invitation-sent',
            detail: { role, count },
            createdAt: now,
          })
          .run();
      }
      return { invited, auditIds };
    });
  }

  /** Who is invited and has not joined, newest first, for a member who may invite. Nothing for anybody else. */
  invitationsFor(actor: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const lead = this.#actor(tx, actor);
      if (!lead) return;
      if (expected !== undefined && expected !== lead.id) return 'member-changed' as const;
      if (!can(lead, 'invite')) return;
      const newestFirst = [desc(invitations.createdAt), invitations.email];
      return tx
        .select()
        .from(invitations)
        .orderBy(...newestFirst)
        .all();
    });
  }

  /**
   * Cancels invitations, for a member who may invite, and names those there were to cancel. A
   * cancelled invitation makes nobody a member, whatever link is still out: `join` finds none by
   * its name.
   */
  cancelInvitations(
    actor: string,
    ids: string[],
    now: Date,
    expected?: string,
    rollbackAuditIds?: string[],
  ): string[] | undefined {
    return this.#db.transaction((tx) => {
      const lead = this.#actor(tx, actor);
      if (!lead || (expected !== undefined && lead.id !== expected) || !can(lead, 'invite'))
        return undefined;
      const named = (id: string) => eq(invitations.id, id);
      const removed: (typeof invitations.$inferSelect)[] = [];
      for (const id of ids) {
        const deleted = tx.delete(invitations).where(named(id)).returning().get();
        if (deleted) removed.push(deleted);
      }
      if (rollbackAuditIds) {
        for (const auditId of rollbackAuditIds) {
          tx.delete(auditLog).where(eq(auditLog.id, auditId)).run();
        }
      } else if (removed.length > 0) {
        // Record cancelled invitations by role and count only — never the email address (answer A30).
        const byRole = new Map<Role, number>();
        for (const { role } of removed) byRole.set(role, (byRole.get(role) ?? 0) + 1);
        for (const [role, count] of byRole) {
          tx.insert(auditLog)
            .values({
              id: crypto.randomUUID(),
              memberId: lead.id,
              kind: 'invitation-cancelled',
              detail: { role, count },
              createdAt: now,
            })
            .run();
        }
      }
      return removed.map(({ id }) => id);
    });
  }

  /**
   * Swaps in a demo chapter in one step: its people, teams, tasks, publications, and what every
   * chapter starts with, under ids that every reset gives again. This is the demo data's alone. Anywhere but in the local
   * app and the preview it refuses. And it swaps only a store that is a demo chapter's by its own
   * mark: one that holds nothing yet, one of these people, or the demo playbook. Whatever a lead
   * there has added since goes with the rest. No lead can take the mark of its people away: a
   * removed member keeps their row (`changeMember`). Any other store is a chapter that somebody started:
   * it is never emptied, and the answer is false. A statement binds at most 100 values: 20 people.
   */
  async loadDemo(
    people: (typeof members.$inferInsert)[],
    now: Date,
    demoTeams: DemoTeam[] = [],
    demoTask?: DemoTask,
    news: (typeof publications.$inferInsert)[] = [],
    finished?: FinishedDemoTask,
    demoPlaybook?: typeof playbooks.$inferInsert,
    schedule?: {
      events: (typeof events.$inferInsert)[];
      signups: (typeof signups.$inferInsert)[];
      roles?: (typeof eventRoles.$inferInsert)[];
      proposal?: typeof proposals.$inferInsert;
      comment?: typeof proposalComments.$inferInsert;
    },
  ): Promise<boolean> {
    if (!['local', 'preview'].includes(this.env.ENVIRONMENT ?? '')) {
      throw new Error('Demo data is for the local app and the preview only.');
    }
    const loaded = this.#db.transaction((tx) => {
      const ofTheDemo = (member: { userId: string }) =>
        people.some(({ userId }) => userId === member.userId);
      const itsMark =
        !holdsAnything(tx) ||
        tx.select().from(members).all().some(ofTheDemo) ||
        holdsTheDemoPlaybook(tx);
      if (!itsMark) return false;
      empty(tx);
      writeStartingContent(tx, startingRows(now, demoId));
      if (people.length > 0)
        tx.insert(members)
          .values(people.map((person) => ({ ...person, redemptionRef: crypto.randomUUID() })))
          .run();
      for (const person of people) if (person.name) stepDone(tx, person.id, 'profile', now);
      writeDemoTeams(tx, demoTeams, now);
      if (demoPlaybook) tx.insert(playbooks).values(demoPlaybook).run();
      if (schedule?.proposal) tx.insert(proposals).values(schedule.proposal).run();
      if (schedule?.comment) tx.insert(proposalComments).values(schedule.comment).run();
      if (schedule?.events.length) tx.insert(events).values(schedule.events).run();
      if (schedule?.roles?.length) tx.insert(eventRoles).values(schedule.roles).run();
      if (schedule?.signups.length) tx.insert(signups).values(schedule.signups).run();
      if (news.length) tx.insert(publications).values(news).run();
      if (finished) {
        writeFinishedDemoTask(tx, finished, now);
        stepDone(tx, finished.holderId, 'claim', now);
      }
      if (demoTask) writeDemoTask(tx, demoTask, now);
      return true;
    });
    // Nobody holds anything now: whatever the store was to wake for went with the rest.
    if (loaded) {
      this.ctx.storage.kv.delete(runsOutKey);
      for (const [key] of this.ctx.storage.kv.list({ prefix: maintainerFeedbackRetryPrefix })) {
        this.ctx.storage.kv.delete(key);
      }
    }
    if (loaded) await this.#woken(this.#withNotices(now, (tx) => this.#pass(tx, now)));
    return loaded;
  }

  /**
   * A demo chapter's people by name, for the demo roster: who and in what role, nothing of their
   * profile. A removed member is not among them. It takes no asker, so the store bounds it
   * itself: a store that does not hold the demo playbook is a chapter that somebody started, and
   * lists nobody, whoever asks and whatever the route before it checked.
   */
  listMembers(): Pick<typeof members.$inferSelect, 'id' | 'userId' | 'name' | 'role'>[] {
    const { id, userId, name, role } = members;
    const here = ne(members.status, 'removed');
    return this.#db.transaction((tx) =>
      holdsTheDemoPlaybook(tx)
        ? tx.select({ id, userId, name, role }).from(members).where(here).orderBy(name).all()
        : [],
    );
  }

  /**
   * Who this user is in this chapter, if they are in it and can open it, for their own eyes:
   * before they have said their name, the email they were invited by. A paused or removed member
   * is nobody here: every reading and every change of a member asks this first, or `#may`.
   */
  memberOf(userId: string): (Pick<WhoAmI, 'name'> & { role: Role }) | undefined {
    const { name, email, role } = members;
    const found = this.#db
      .select({ name, email, role })
      .from(members)
      .where(activeMember(userId))
      .get();
    return found && { name: found.name || (found.email ?? ''), role: found.role };
  }

  /** A member's own profile here, with their photo's name and never the photo itself. */
  profileOf(userId: string): OwnProfile | undefined {
    const {
      id,
      name,
      role,
      status,
      email,
      line,
      work,
      skills,
      wants,
      timeZone,
      showEmail,
      showWorking,
      redemptionRef,
    } = members;
    const found = this.#db
      .select({
        id,
        name,
        role,
        status,
        email,
        line,
        work,
        skills,
        wants,
        timeZone,
        showEmail,
        showWorking,
        redemptionRef,
      })
      .from(members)
      .where(activeMember(userId))
      .get();
    if (!found) return undefined;
    const photo = this.#db
      .select({ id: photos.id })
      .from(photos)
      .where(eq(photos.memberId, found.id));
    const onPartnershipsTeam = this.#db.transaction((tx) => isOnPartnershipsTeam(tx, found.id));
    const { redemptionRef: reference, ...profile } = found;
    return {
      ...profile,
      email: profile.email ?? '',
      photo: photo.get()?.id ?? null,
      onPartnershipsTeam,
      ...(!profile.name && reference ? { registrationReference: reference } : {}),
    };
  }

  /** A member's own profile here (`profileOf`), with the accent their chapter's screens are drawn in. */
  meOf(userId: string): { member: OwnProfile; accent: Accent } | undefined {
    const member = this.profileOf(userId);
    return member && { member, accent: this.#db.transaction(accentOf) };
  }

  /** Keeps what a member says of themselves here, whole, and answers it as it is kept now. */
  async saveProfile(userId: string, profile: Profile, now: Date, expected?: string) {
    const changed = await this.#write(
      userId,
      now,
      (tx, actor) => {
        if (expected !== undefined && expected !== actor.id) return 'member-changed' as const;
        // Whether they are shown among who is working now stays as it was where the profile does
        // not say it: an update leaves a column alone whose value is undefined.
        const { relisted } = relisting(tx, actor.id, now, () =>
          tx
            .update(members)
            .set({ ...profile, updatedAt: now })
            .where(eq(members.id, actor.id))
            .run(),
        );
        stepDone(tx, actor.id, 'profile', now);
        return { id: actor.id, relisted };
      },
      true,
    );
    if (changed === undefined) return;
    if (changed === 'member-changed') return 'member-changed' as const;
    if (changed.relisted) this.broadcast(liveEvents.working);
    const saved = this.profileOf(userId);
    return saved?.id === changed.id ? saved : undefined;
  }

  /** Keeps a member's photo, in place of the one before, and answers the new photo's name. */
  keepPhoto(userId: string, jpeg: ArrayBuffer, now: Date, expected?: string): string | undefined {
    return this.#db.transaction((tx) => {
      const member = tx.select().from(members).where(activeMember(userId)).get();
      if (!member) return undefined;
      if (expected !== undefined && expected !== member.id) return 'member-changed';
      const photo = { memberId: member.id, id: crypto.randomUUID(), jpeg, createdAt: now };
      tx.delete(photos).where(eq(photos.memberId, member.id)).run();
      tx.insert(photos).values(photo).run();
      return photo.id;
    });
  }

  /** Takes a member's photo away. Whether they are a member here. */
  removePhoto(userId: string, expected?: string): boolean | 'member-changed' {
    return this.#db.transaction((tx) => {
      const member = tx.select().from(members).where(activeMember(userId)).get();
      if (member && expected !== undefined && expected !== member.id) return 'member-changed';
      if (member) tx.delete(photos).where(eq(photos.memberId, member.id)).run();
      return member !== undefined;
    });
  }

  /** Members as the other members see them (`seen`), with a photo's name and never the photo. */
  #seen(
    where: ReturnType<typeof and>,
    toLead: boolean,
    includeUnnamed = false,
    db: Pick<Transaction, 'select'> = this.#db,
  ): Person[] {
    const named = includeUnnamed ? where : and(ne(members.name, ''), where);
    const rows = db
      .select(seenColumns)
      .from(members)
      .leftJoin(photos, eq(photos.memberId, members.id))
      .where(named)
      .all();
    return rows.map(seen(toLead));
  }

  /**
   * A member as the other members see them, asked for by one of them: their email only where they
   * chose to show it. Nothing for an actor who is not a member here, and nothing of somebody who
   * has not said their name yet: there is nothing of them to see. A removed member is still found
   * by their id, by name and nothing else, for what they did here.
   */
  personFor(userId: string, memberId: string, expected?: string): Person | null | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && expected !== actor.id) return null;
      const lead = can(actor, 'manage-members');
      // To a member who is no lead, a paused member is nobody (answer A22).
      const shown = lead ? undefined : ne(members.status, 'paused');
      return this.#seen(and(eq(members.id, memberId), shown), lead, false, tx)[0];
    });
  }

  /**
   * The chapter's people, for one of its members, by name, as `personFor` shows each: everybody
   * who has said their name and can open the chapter, and, for a lead, who is paused as well.
   * Nothing for anybody else.
   */
  peopleFor(userId: string, expected?: string): Person[] | null | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return;
      if (expected !== undefined && actor.id !== expected) return null;
      const lead = can(actor, 'manage-members');
      const here = lead ? ne(members.status, 'removed') : isActive;
      return this.#seen(here, lead, false, tx).sort((one, other) =>
        one.name.localeCompare(other.name, 'en'),
      );
    });
  }

  awaitingName(userId: string, expected: string) {
    return this.#db.transaction((tx) => {
      const lead = this.#actor(tx, userId);
      if (!lead) return;
      if (lead.id !== expected) return 'identity' as const;
      if (!lead.name || !can(lead, 'manage-members')) return;
      const waiting = tx
        .select({ id: members.id, reference: members.redemptionRef })
        .from(members)
        .where(and(eq(members.name, ''), ne(members.status, 'removed')))
        .orderBy(members.createdAt, members.id)
        .all();
      return {
        memberId: lead.id,
        members: waiting.map(({ id, reference }) => {
          if (!reference) throw new Error('An unfinished membership needs a redemption reference.');
          return { id, reference };
        }),
      };
    });
  }

  /**
   * Changes one member's role, or where their membership stands, for a member who may (by the one
   * permissions function), and nothing at all for anybody else. In one transaction, so of two
   * leads who demote each other at the same moment the second finds that they no longer may. A
   * change that would leave the chapter without an active lead is refused, and a member who was
   * removed, or never was, is `gone`. Removing keeps the row and the name, and forgets the rest of
   * the profile, the photo, every team they are on, their requests to join one, and any team they
   * coordinate. Removing somebody removed already changes nothing and answers as the
   * first time did, so that the directory's part, which may have failed then, can be done again.
   * Answers whose membership changed, for the directory's part.
   */
  async changeMember(
    actor: string,
    memberId: string,
    change: MemberChange,
    now: Date,
    pending?: { expectedMember: string; reference: string },
    expected?: string,
  ): Promise<
    { userId: string; person: Person } | { refused: 'gone' | 'lastLead' | 'identity' } | undefined
  > {
    type Answer =
      | { userId: string; person: Person; placesChanged: boolean; relisted: boolean }
      | { refused: 'gone' | 'lastLead' | 'identity' }
      | undefined;
    const answer = this.#db.transaction((tx): Answer => {
      const lead = this.#actor(tx, actor);
      if (lead && expected !== undefined && lead.id !== expected) return { refused: 'identity' };
      if (!lead?.name || !can(lead, 'manage-members')) return;
      if (pending && pending.expectedMember !== lead.id) return { refused: 'identity' };
      let placesChanged = false;
      const everybody = tx.select().from(members).all();
      // Recheck the name inside the removal transaction: a person may have completed setup since the list opened.
      const member = everybody.find((row) => row.id === memberId);
      const removeBeforeName = pending !== undefined;
      if (
        !member ||
        (removeBeforeName
          ? member.name ||
            member.redemptionRef !== pending.reference ||
            !('status' in change && change.status === 'removed')
          : !member.name)
      )
        return { refused: 'gone' };
      const again =
        member.status === 'removed' && 'status' in change && change.status === 'removed';
      if (member.status === 'removed' && !again) return { refused: 'gone' };
      if (
        leavesNoLead(
          everybody.filter((row) => row.name),
          member,
          change,
        )
      )
        return { refused: 'lastLead' };
      // A repeat may still need to settle the directory, but must keep the first audit and time.
      if (pending && again) {
        const [person] = this.#seen(eq(members.id, memberId), true, true);
        if (!person) throw new Error('The removed membership is missing.');
        return { userId: member.userId, person, placesChanged: false, relisted: false };
      }
      if (pending) {
        tx.insert(auditLog)
          .values({
            id: crypto.randomUUID(),
            kind: 'membership-removed',
            memberId: lead.id,
            detail: { targetId: memberId, reference: pending.reference },
            createdAt: now,
          })
          .run();
      }
      // Record previous chapter role before updating so Growth's "roles I held" keeps history.
      if ('role' in change && change.role !== member.role) {
        const previous = tx
          .select({ endedAt: memberRoleHistory.endedAt })
          .from(memberRoleHistory)
          .where(eq(memberRoleHistory.memberId, memberId))
          .orderBy(desc(memberRoleHistory.endedAt))
          .limit(1)
          .get();
        tx.insert(memberRoleHistory)
          .values({
            id: crypto.randomUUID(),
            memberId,
            role: member.role,
            startedAt: previous?.endedAt ?? member.createdAt,
            endedAt: now,
          })
          .run();
        tx.insert(auditLog)
          .values({
            id: crypto.randomUUID(),
            memberId: lead.id,
            kind: 'role-changed',
            detail: { targetId: memberId, from: member.role, to: change.role },
            createdAt: now,
          })
          .run();
        // A demoted lead loses existing record shares so re-promotion never silently re-grants access.
        if (member.role === 'lead' && change.role !== 'lead') {
          tx.delete(recordShares).where(eq(recordShares.leadId, memberId)).run();
        }
      }
      if ('status' in change && change.status !== member.status) {
        if (change.status === 'paused') {
          tx.insert(auditLog)
            .values({
              id: crypto.randomUUID(),
              memberId: lead.id,
              kind: 'membership-paused',
              detail: { targetId: memberId },
              createdAt: now,
            })
            .run();
        } else if (change.status === 'active') {
          tx.insert(auditLog)
            .values({
              id: crypto.randomUUID(),
              memberId: lead.id,
              kind: 'membership-resumed',
              detail: { targetId: memberId },
              createdAt: now,
            })
            .run();
        } else if (!pending) {
          tx.insert(auditLog)
            .values({
              id: crypto.randomUUID(),
              memberId: lead.id,
              kind: 'member-removed',
              detail: { targetId: memberId },
              createdAt: now,
            })
            .run();
        }
      }
      // A member who is paused or removed leaves who is working now; resumed, they return (story 7.3).
      const { relisted } = relisting(tx, memberId, now, () =>
        tx.update(members).set(changed(change, now)).where(eq(members.id, memberId)).run(),
      );
      if ('status' in change && change.status !== 'active') {
        placesChanged = leaveFutureEvents(tx, memberId, now);
        releaseFutureRoles(tx, memberId, now);
        tx.delete(mailQueue).where(eq(mailQueue.memberId, memberId)).run();
        tx.delete(digestSchedule).where(eq(digestSchedule.memberId, memberId)).run();
      }
      if ('status' in change && change.status === 'removed') {
        tx.update(signups).set({ deviceZone: null }).where(eq(signups.memberId, memberId)).run();
        // Off every team, with their requests, and coordinating none: in the same transaction.
        // Their focus sessions go too, and their goal: a member's focus time is theirs alone
        // (stories 7.1 and 7.4); their private Growth record edits, shares and role history
        // (story 9.1); saved opportunities (story 9.4); and app feedback (story 10.1). Their Rank
        // choice is recorded as opted out (`takingPart = false`) instead of deleted so re-inviting
        // them later never silently re-lists them on current or past boards (Epic 8 M1).
        const theirs = [
          photos,
          teamMembers,
          joinRequests,
          focusSessions,
          weeklyGoals,
          opportunitySaves,
          feedbackNotifications,
          feedback,
          recordEntries,
          recordShares,
          memberRoleHistory,
          releaseNoteOptIns,
        ];
        for (const table of theirs) {
          tx.delete(table).where(eq(table.memberId, memberId)).run();
        }
        keepMemberOffRank(tx, memberId);
        tx.update(feedback).set({ repliedBy: null }).where(eq(feedback.repliedBy, memberId)).run();
        clearMemberGoals(tx, memberId);
        tx.delete(recordShares).where(eq(recordShares.leadId, memberId)).run();
        tx.update(teams)
          .set({ coordinatorId: null })
          .where(eq(teams.coordinatorId, memberId))
          .run();
        removeOneOnOnesOfMember(tx, memberId);
        unassignPartnersOfMember(tx, memberId);
        tx.delete(importRequests).where(eq(importRequests.actorId, memberId)).run();
        clearFileLinkAuthor(tx, memberId);
      }
      // The private removal receipt can include the unnamed row after its contact details were erased.
      const [person] = this.#seen(eq(members.id, memberId), true, removeBeforeName);
      if (!person) throw new Error('A member who was just changed is not there.');
      return { userId: member.userId, person, placesChanged, relisted };
    });
    if (answer && 'person' in answer && 'status' in change) {
      await this.#woken(this.#withNotices(now, (tx) => this.#pass(tx, now)));
    }
    if (answer && 'person' in answer && 'role' in change) {
      this.#notifyTabs(memberId);
    }
    if (answer && 'person' in answer && answer.relisted) this.broadcast(liveEvents.working);
    // Somebody who can open the chapter no longer hears nothing more of it, from this moment.
    if (answer && 'person' in answer && 'status' in change && change.status !== 'active') {
      this.#closeTabsOf(memberId);
      if (answer.placesChanged) this.broadcast(liveEvents.events);
    }
    return answer && 'person' in answer ? { userId: answer.userId, person: answer.person } : answer;
  }

  /** The chapter's teams, for one of its members (`teams.ts`), and nothing for anybody else. */
  teamsFor(userId: string, expected?: string): Teams | null | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expected !== undefined && actor.id !== expected) return null;
      return actor && teamsFor(tx, actor);
    });
  }

  /**
   * A change to the chapter's teams, in one transaction, for a member who may (`teams.ts`): nothing
   * for an actor who may not, or who is no member here.
   */
  changeTeams(userId: string, change: TeamChange, now: Date, expected?: string): TeamAnswer | null {
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expected !== undefined && actor.id !== expected) return null;
      return actor && changeTeams(tx, actor, change, now);
    });
    if (result && 'teams' in result) {
      if (change.kind === 'add')
        for (const id of change.members) this.#notifyTabs(id, liveEvents.onboarding);
      if (change.kind === 'answer' && change.accept)
        this.#notifyTabs(change.member, liveEvents.onboarding);
      if (change.kind === 'remove') this.#notifyTabs(change.member);
    }
    return result;
  }

  /** The chapter's tasks as one of its members may see them (`tasks.ts`), and nothing for anybody else. */
  tasksFor(userId: string, expected?: string): Tasks | null | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expected !== undefined && actor.id !== expected) return null;
      return actor && tasksFor(tx, actor);
    });
  }

  /**
   * Writes a new task, in one transaction (`tasks.ts`): a suggestion for any member, a draft or a
   * published task for a member who may publish. Nothing for anybody else.
   */
  async startTask(userId: string, asked: NewTask, now: Date): Promise<TaskAnswer> {
    return this.#boardChanged(
      await this.#write(userId, now, (tx, actor) => {
        const created = startTask(tx, actor, asked, now);
        if (asked.state === 'open' && created && !('refused' in created)) {
          enqueueSlackUpdate(
            tx,
            'taskPublished',
            `New task on the board: “${created.title}” (${actor.name || 'A chapter lead'}).`,
            now,
          );
        }
        return created;
      }),
    );
  }

  /**
   * A write to the chapter's tasks, their discussion, its settings, a member's profile or their
   * focus session, for a member here, in one transaction with the nudges due by then (`nudges.ts`, story 3.7): a task claimed on its due
   * day is nudged at once, and whatever changed, a zone included, moves the store's one alarm to
   * the next moment anything is due. Nothing is written, and the alarm is left as it is, for
   * anybody who is not an active member here.
   */
  async #write<Answer>(
    userId: string,
    now: Date,
    change: (tx: Transaction, actor: typeof members.$inferSelect) => Answer,
    eventTimesChanged = false,
    onCommitted?: (answer: Answer) => void,
  ): Promise<Answer | undefined> {
    const [answer, nudged] = this.#withNotices(now, (tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return [undefined, undefined] as const;
      return [change(tx, actor), this.#pass(tx, now, eventTimesChanged)] as const;
    });
    if (answer !== undefined) onCommitted?.(answer);
    if (nudged) await this.#woken(nudged);
    return answer;
  }

  /** Notify only members whose rows were added or whose event reminder receipts expired. */
  #withNotices<Answer>(now: Date, change: (tx: Transaction) => Answer): Answer {
    const listening = this.ctx.getWebSockets().length > 0;
    const { answer, recipients } = this.#db.transaction((tx) => {
      // Purge before recording rowids: SQLite may reuse the ID of the last deleted receipt.
      const expired = this.#eventDue(now) ? expireEventReminders(tx, now) : [];
      const expiredPartners = this.#partnerDue(now) ? expirePartnerReminders(tx, now) : [];
      const last = listening
        ? tx.get<{ notice: number; reminder: number; partner: number }>(
            sql`SELECT (SELECT coalesce(max(rowid),0) FROM notifications) AS notice,
              (SELECT coalesce(max(rowid),0) FROM event_reminders) AS reminder,
              (SELECT coalesce(max(rowid),0) FROM partner_reminders) AS partner`,
          )
        : undefined;
      const answer = change(tx);
      const recipients = last
        ? tx.all<{ id: string }>(
            sql`SELECT DISTINCT member_id AS id FROM notifications WHERE rowid > ${last.notice}
              UNION SELECT member_id FROM event_reminders WHERE rowid > ${last.reminder}
              UNION SELECT member_id FROM partner_reminders WHERE rowid > ${last.partner}`,
          )
        : [];
      return {
        answer,
        recipients: new Set([...expired, ...expiredPartners, ...recipients].map(({ id }) => id)),
      };
    });
    for (const id of recipients) this.#notifyTabs(id);
    return answer;
  }

  #notifyTabs(id: string, event: string = liveEvents.notifications) {
    for (const socket of this.ctx.getWebSockets('bell:' + id)) socket.send(event);
  }

  #eventDue(now: Date) {
    return this.#eventWake === undefined || (this.#eventWake !== null && this.#eventWake <= now);
  }

  #partnerDue(now: Date) {
    return (
      this.#partnerWake === undefined || (this.#partnerWake !== null && this.#partnerWake <= now)
    );
  }

  /**
   * One pass of what the store does by the clock. `atWake` says that the store's own wake runs it
   * (`#deliverAt`) and not a member's write.
   */
  #pass(tx: Transaction, now: Date, eventTimesChanged = true, atWake = false) {
    const nudge = nudgePass(tx, now);
    const digest = scheduleDigests(tx, now);
    const eventWake =
      eventTimesChanged || this.#eventDue(now)
        ? remindAboutEvents(tx, now)
        : (this.#eventWake ?? undefined);
    const partnerWake = remindAboutPartners(tx, now);
    // The moment the store waits for, at which a listed session's time is up (story 7.3), is kept
    // in its storage, so a store that slept still has it. Only the store's own wake tells the tabs
    // that it has come. A member's write that finds it due leaves it standing, and the alarm with
    // it: no word is said at the moment of anybody's action but for what that action changed.
    const awaited = this.ctx.storage.kv.get<number>(runsOutKey);
    const due = awaited !== undefined && awaited <= now.getTime();
    const runsOut = due && !atWake ? new Date(awaited) : nextRunsOut(tx, now);
    const wake = earliest(nudge.wake, digest, eventWake, partnerWake, runsOut);
    return { moved: nudge.moved, wake, eventWake, partnerWake, ranOut: due && atWake, runsOut };
  }

  #nextWake(wake: Date | undefined, now: Date) {
    // NULL means a fresh job is eligible now; otherwise the first persisted deadline wins.
    const queuedMail = this.#db
      .select({ at: mailQueue.retryAt })
      .from(mailQueue)
      .orderBy(mailQueue.retryAt)
      .limit(1)
      .get();
    const queuedSlack = this.#db
      .select({ at: slackPosts.retryAt })
      .from(slackPosts)
      .where(eq(slackPosts.status, 'queued'))
      .orderBy(slackPosts.retryAt)
      .limit(1)
      .get();
    return earliest(
      wake,
      queuedMail ? (queuedMail.at ?? now) : undefined,
      queuedSlack ? (queuedSlack.at ?? now) : undefined,
      this.#nextMaintainerFeedbackRetryAt(),
    );
  }

  async #wakeForSlack(now: Date): Promise<void> {
    const queued = this.#db
      .select({ at: slackPosts.retryAt })
      .from(slackPosts)
      .where(eq(slackPosts.status, 'queued'))
      .orderBy(slackPosts.retryAt)
      .limit(1)
      .get();
    if (!queued) return;
    const due = (queued.at ?? now).getTime();
    const current = await this.ctx.storage.getAlarm();
    if (current === null || due < current) await this.ctx.storage.setAlarm(due);
  }

  async #wakeForMaintainerFeedback(id: string, now: Date): Promise<void> {
    const key = maintainerFeedbackRetryKey(id);
    const existing = this.ctx.storage.kv.get<MaintainerFeedbackRetry>(key);
    const due = existing ? existing.retryAt : now.getTime() + 60_000;
    if (!existing) {
      this.ctx.storage.kv.put<MaintainerFeedbackRetry>(key, { attempts: 0, retryAt: due });
    }
    const current = await this.ctx.storage.getAlarm();
    if (current === null || due < current) await this.ctx.storage.setAlarm(due);
  }

  async #woken(
    state: Nudged & {
      eventWake: Date | undefined;
      partnerWake: Date | undefined;
      ranOut: boolean;
      runsOut: Date | undefined;
    },
    now = clock.now(),
  ): Promise<void> {
    this.#eventWake = state.eventWake ?? null;
    this.#partnerWake = state.partnerWake ?? null;
    if (state.runsOut) this.ctx.storage.kv.put(runsOutKey, state.runsOut.getTime());
    else this.ctx.storage.kv.delete(runsOutKey);
    const { moved } = state;
    const wake = this.#nextWake(state.wake, now);
    if (moved) this.broadcast(liveEvents.tasks);
    if (state.ranOut) this.broadcast(liveEvents.working);
    if (wake) await this.ctx.storage.setAlarm(wake.getTime());
    else await this.ctx.storage.deleteAlarm();
  }

  /**
   * The store's alarm (story 3.7): the runtime calls it at the moment the last pass asked for, and
   * it runs one pass of the nudges at the clock's now, inside this chapter's store and no other.
   * At-least-once: a pass that failed, or an alarm that could not be set, is run again, and
   * writes nothing twice.
   */
  override async alarm(): Promise<void> {
    await this.#deliverAt(clock.now());
  }

  async #flushSlack(): Promise<void> {
    const adapter = slackAdapterFor(this.env);
    for (let attempted = 0; attempted < 25; attempted++) {
      const next = await this.ctx.blockConcurrencyWhile(async () => {
        const queued = this.#db.transaction((tx) => pendingSlackPost(tx, clock.now()));
        if (!queued) return 'empty' as const;
        const { post, webhookUrl } = queued;
        if (!webhookUrl) {
          this.#db.transaction((tx) => {
            markSlackOutcomeFailed(tx, post.id, post.attempts, false, clock.now());
          });
          return 'failed' as const;
        }
        const outcome = await adapter.send({ webhookUrl, text: post.text });
        this.#db.transaction((tx) => {
          if (outcome.ok) markSlackDelivered(tx, post.id, post.attempts, clock.now());
          else markSlackOutcomeFailed(tx, post.id, post.attempts, outcome.retryable, clock.now());
        });
        return outcome.ok ? ('delivered' as const) : ('retry' as const);
      });
      if (next === 'empty') break;
    }
  }

  #queuedMaintainerFeedback(): { id: string; key: string; retry: MaintainerFeedbackRetry }[] {
    const entries: { id: string; key: string; retry: MaintainerFeedbackRetry }[] = [];
    for (const [key, retry] of this.ctx.storage.kv.list<MaintainerFeedbackRetry>({
      prefix: maintainerFeedbackRetryPrefix,
    })) {
      const id = key.slice(maintainerFeedbackRetryPrefix.length);
      if (!id || typeof retry.retryAt !== 'number') {
        this.ctx.storage.kv.delete(key);
        continue;
      }
      entries.push({ id, key, retry });
    }
    return entries;
  }

  #activeMaintainerFeedbackRetries(): {
    id: string;
    key: string;
    retry: MaintainerFeedbackRetry;
  }[] {
    const queued = this.#queuedMaintainerFeedback();
    if (queued.length === 0) return [];
    const pendingIds = this.#db.transaction((tx) =>
      pendingMaintainerFeedbackIds(
        tx,
        queued.map((entry) => entry.id),
      ),
    );
    const active: { id: string; key: string; retry: MaintainerFeedbackRetry }[] = [];
    for (const entry of queued) {
      if (pendingIds.has(entry.id)) active.push(entry);
      else this.ctx.storage.kv.delete(entry.key);
    }
    return active;
  }

  #nextMaintainerFeedbackRetryAt(): Date | undefined {
    let earliestAt: number | undefined;
    for (const { retry } of this.#activeMaintainerFeedbackRetries()) {
      if (earliestAt === undefined || retry.retryAt < earliestAt) {
        earliestAt = retry.retryAt;
      }
    }
    return earliestAt === undefined ? undefined : new Date(earliestAt);
  }

  #recordMaintainerFeedbackFailure(id: string, permanent = false, now: Date = clock.now()): void {
    const key = maintainerFeedbackRetryKey(id);
    if (permanent) {
      this.ctx.storage.kv.delete(key);
      return;
    }
    const previous = this.ctx.storage.kv.get<MaintainerFeedbackRetry>(key);
    const attempts = (previous?.attempts ?? 0) + 1;
    if (attempts >= maxMaintainerFeedbackAttempts) {
      this.ctx.storage.kv.delete(key);
      console.error(`dropping maintainer feedback delivery ${id} after ${attempts} retries`);
      return;
    }
    const retryAt = now.getTime() + 60_000 * 2 ** (attempts - 1);
    this.ctx.storage.kv.put<MaintainerFeedbackRetry>(key, { attempts, retryAt });
  }

  #maintainerFeedbackDue(now: Date): boolean {
    const nextAt = this.#nextMaintainerFeedbackRetryAt();
    return nextAt !== undefined && nextAt.getTime() <= now.getTime();
  }

  async #flushMaintainerFeedback(now: Date): Promise<void> {
    const due = this.#activeMaintainerFeedbackRetries()
      .filter(({ retry }) => retry.retryAt <= now.getTime())
      .sort((a, b) => a.retry.retryAt - b.retry.retryAt || a.id.localeCompare(b.id))
      .slice(0, 25);
    if (due.length === 0) return;

    const chapterId = this.ctx.id.name;
    if (!chapterId) {
      for (const entry of due) this.#recordMaintainerFeedbackFailure(entry.id, true, now);
      return;
    }
    let chapter: { slug: string; name: string } | undefined;
    try {
      chapter = await openDirectory(this.env)
        .select({ slug: directoryChapters.slug, name: directoryChapters.name })
        .from(directoryChapters)
        .where(eq(directoryChapters.id, chapterId))
        .get();
    } catch {
      const failedAt = clock.now();
      for (const entry of due) this.#recordMaintainerFeedbackFailure(entry.id, false, failedAt);
      return;
    }
    if (!chapter) {
      for (const entry of due) this.#recordMaintainerFeedbackFailure(entry.id, true, now);
      return;
    }

    for (const entry of due) {
      await this.ctx.blockConcurrencyWhile(async () => {
        const currentNow = clock.now();
        const attemptNow = currentNow.getTime() >= now.getTime() ? currentNow : now;
        const currentRetry = this.ctx.storage.kv.get<MaintainerFeedbackRetry>(entry.key);
        if (!currentRetry || currentRetry.retryAt > attemptNow.getTime()) return;
        const handoff = this.#db.transaction((tx) =>
          pendingMaintainerFeedbackFor(tx, entry.id, chapter.name),
        );
        if (!handoff) {
          this.ctx.storage.kv.delete(entry.key);
          return;
        }
        let delivery: MaintainerFeedbackDeliveryOutcome;
        try {
          delivery = await deliverMaintainerFeedback(this.env, chapter.slug, handoff, attemptNow, {
            maxAttempts: 1,
          });
        } catch {
          this.#recordMaintainerFeedbackFailure(entry.id, false, attemptNow);
          return;
        }
        if (delivery === 'retry') {
          this.#recordMaintainerFeedbackFailure(entry.id, false, attemptNow);
          return;
        }
        if (delivery === 'failed' || delivery === 'skipped') {
          this.#recordMaintainerFeedbackFailure(entry.id, true, attemptNow);
          return;
        }
        this.#db.transaction((tx) => {
          confirmMaintainerFeedbackDelivered(tx, handoff.id, attemptNow);
        });
        this.ctx.storage.kv.delete(entry.key);
      });
    }
  }

  // Only the final membership check and handoff of one email need to be ordered with a
  // change of preferences or a removal. Take the next job afresh after releasing that gate.
  async #deliverAt(now: Date): Promise<void> {
    const pass = () => this.#withNotices(now, (tx) => this.#pass(tx, now, true, true));
    const state = pass();
    const hasMail = Boolean(this.#db.select({ id: mailQueue.id }).from(mailQueue).get());
    const hasSlack = Boolean(
      this.#db
        .select({ id: slackPosts.id })
        .from(slackPosts)
        .where(eq(slackPosts.status, 'queued'))
        .get(),
    );
    const hasMaintainerFeedback = this.#maintainerFeedbackDue(now);
    if (!hasMail && !hasSlack && !hasMaintainerFeedback) {
      await this.#woken(state);
      return;
    }
    if (state.moved) this.broadcast(liveEvents.tasks);
    if (hasMail) {
      // Bounded exponential backoff (1m, 2m, 4m, 8m, 16m; drop after 5 failed retries) tracked in
      // DO KV so a prolonged Resend outage cannot wake chapter Durable Objects every 60s forever.
      const mailRetryBackoffsMs = [60_000, 120_000, 240_000, 480_000, 960_000] as const;
      const mailRetryKey = (id: string) => `mail-retry:${id}`;
      for (let attempted = 0; attempted < 25; attempted++) {
        const result = await this.ctx.blockConcurrencyWhile(async () => {
          const row = this.#db.transaction((tx) => pendingMail(tx, clock.now()));
          if (!row) return 'empty';
          const retryKey = mailRetryKey(row.job.id);
          try {
            const chapterId = this.ctx.id.name;
            if (!chapterId) throw new Error('Missing chapter identity');
            if ((await deliver(this.env, chapterId, row, clock.now())) === 'complete') {
              this.#db.delete(mailQueue).where(eq(mailQueue.id, row.job.id)).run();
              this.ctx.storage.kv.delete(retryKey);
              return 'complete';
            }
          } catch {
            // A failed handoff is deferred like a membership reconciliation, without blocking others.
          }
          const priorAttempts = this.ctx.storage.kv.get<number>(retryKey) ?? 0;
          const delayMs = mailRetryBackoffsMs[priorAttempts];
          if (delayMs === undefined) {
            this.#db.delete(mailQueue).where(eq(mailQueue.id, row.job.id)).run();
            this.ctx.storage.kv.delete(retryKey);
            console.error(`dropping ${row.job.kind} email after ${priorAttempts} retries`);
            return 'complete';
          }
          this.ctx.storage.kv.put(retryKey, priorAttempts + 1);
          this.#db
            .update(mailQueue)
            .set({ retryAt: new Date(clock.now().getTime() + delayMs) })
            .where(eq(mailQueue.id, row.job.id))
            .run();
          return 'retry';
        });
        if (result === 'empty') break;
      }
    }
    if (hasSlack) await this.#flushSlack();
    if (hasMaintainerFeedback) await this.#flushMaintainerFeedback(now);
    // A task or membership may have changed between handoffs; compute the current wake.
    await this.#woken(pass());
  }

  async mailAt(userId: string, at: Date): Promise<boolean> {
    if (this.env.ENVIRONMENT !== 'local' || !this.profileOf(userId)) return false;
    await this.#deliverAt(at);
    return true;
  }

  /**
   * Tells the open tabs when a write put a task on the board, took one off it or changed one
   * there, so that each board asks for its tasks anew. A draft, a suggestion or a decision
   * against one is off the board, and not every member's to know of: those tell no tab anything.
   */
  #boardChanged(answer: TaskAnswer, before?: TaskState): TaskAnswer {
    const onBoard = (state: TaskState | undefined) => state !== undefined && isOnBoard(state);
    if (answer && !('refused' in answer) && (onBoard(before) || onBoard(answer.state))) {
      this.broadcast(liveEvents.tasks);
    }
    return answer;
  }

  /** Whether a task originated from a private 1:1 action item (either via flag or existing link). */
  #isOneOnOneTask(tx: Transaction, id: string, fromOneOnOne?: boolean): boolean {
    if (fromOneOnOne) return true;
    if (fromOneOnOne === undefined) {
      const row = tx
        .select({ fromOneOnOne: tasks.fromOneOnOne })
        .from(tasks)
        .where(eq(tasks.id, id))
        .get();
      if (row?.fromOneOnOne) return true;
    }
    return Boolean(
      tx
        .select({ id: oneOnOneActionItems.id })
        .from(oneOnOneActionItems)
        .where(eq(oneOnOneActionItems.taskId, id))
        .get(),
    );
  }

  /**
   * Changes a task that is not on the board, in one transaction, for a member who may publish
   * (`tasks.ts`): of two who decide on one suggestion at the same moment, the second finds it moved.
   */
  async changeTask(userId: string, id: string, asked: TaskChange, now: Date): Promise<TaskAnswer> {
    const changed = await this.#write(userId, now, (tx, actor) => {
      const was = tx
        .select({ state: tasks.state, fromOneOnOne: tasks.fromOneOnOne })
        .from(tasks)
        .where(eq(tasks.id, id))
        .get();
      const result = changeTask(tx, actor, id, asked, now);
      if (
        asked.state === 'open' &&
        was?.state !== 'open' &&
        result &&
        !('refused' in result) &&
        !this.#isOneOnOneTask(tx, id, was?.fromOneOnOne)
      ) {
        enqueueSlackUpdate(
          tx,
          'taskPublished',
          `New task on the board: “${result.title}” (${actor.name || 'A chapter lead'}).`,
          now,
        );
      }
      return [result, was?.state] as const;
    });
    return this.#boardChanged(changed?.[0], changed?.[1]);
  }

  /** Check the initiating member inside the same transaction as the move and its XP or notices. */
  async #moveTask(
    userId: string,
    now: Date,
    expected: string | undefined,
    move: (tx: Transaction, actor: typeof members.$inferSelect) => TaskAnswer,
    notifyBoard = true,
  ) {
    const answer = await this.#write(userId, now, (tx, actor) =>
      expected === undefined || expected === actor.id
        ? move(tx, actor)
        : ('member-changed' as const),
    );
    return answer === 'member-changed' || !notifyBoard ? answer : this.#boardChanged(answer);
  }

  /**
   * Claims an open task for the member who asks, in one transaction (`tasks.ts`): of two who claim
   * at one moment, the second finds it gone. A fourth task is refused.
   */
  async claimTask(
    userId: string,
    id: string,
    now: Date,
    expected?: string,
    viaClaude = false,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(userId, now, expected, (tx, actor) =>
      claimTask(tx, actor, id, now, viaClaude),
    );
  }

  /**
   * Gives a task to a member to hold, for a member who may assign tasks (`tasks.ts`), and tells
   * them, in one transaction; a task somebody else holds is taken from them first, with a reason,
   * and they are told (answer A36). Nothing for anybody else.
   */
  async assignTask(
    userId: string,
    id: string,
    member: string,
    reason: string | undefined,
    now: Date,
    expected?: string,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(userId, now, expected, (tx, actor) =>
      assignTask(tx, actor, id, member, reason, now),
    );
  }

  /**
   * The holder's answer to the question whether they are still on a task (`nudges.ts`, story 3.7):
   * one event, in one transaction, for the holder alone. Nothing for anybody else.
   */
  async stillOnIt(
    userId: string,
    id: string,
    now: Date,
    expected?: string,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(userId, now, expected, (tx, actor) => stillOnIt(tx, actor, id, now));
  }

  /**
   * The holder's other answer (`nudges.ts`, story 3.7): the question is put off for a day, once for
   * each hold, in one transaction, for the holder alone. Nothing for anybody else, and nothing for
   * the open tabs: nothing on the board or in the activity changed.
   */
  snoozeNudge(
    userId: string,
    id: string,
    now: Date,
    expected?: string,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(
      userId,
      now,
      expected,
      (tx, actor) => snoozeTask(tx, actor, id, now),
      false,
    );
  }

  /**
   * Lets days pass in the chapter, for the local app's browser tests (`nudges.ts`, story 3.7), as
   * one of its members, and for nobody else. In the local app alone: anywhere else it refuses, as
   * the demo data does, whatever route led here. Whether the days passed.
   */
  async daysPass(userId: string, days: number, now: Date): Promise<boolean | undefined> {
    if (this.env.ENVIRONMENT !== 'local') {
      throw new Error('Days pass by hand in the local app only.');
    }
    const expiredPartners: string[] = [];
    const passed = await this.#write(userId, now, (tx) => {
      daysPass(tx, days);
      for (const row of expirePartnerReminders(tx, now)) expiredPartners.push(row.id);
      return true;
    });
    if (passed) {
      for (const id of new Set(expiredPartners)) this.#notifyTabs(id);
      this.broadcast(liveEvents.tasks);
    }
    return passed;
  }

  /** Gives a task back with a reason, for the member who holds it or one who may assign tasks (`tasks.ts`), in one transaction. Nothing for anybody else. */
  async giveBackTask(
    userId: string,
    id: string,
    reason: string,
    now: Date,
    expected?: string,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(userId, now, expected, (tx, actor) =>
      giveBackTask(tx, actor, id, reason, now),
    );
  }

  /**
   * Hands a task in for review, for the member who holds it (`tasks.ts`), in one transaction: the
   * submission is kept, the task is in review, and its reviewer is told. Nothing for anybody else.
   */
  async submitTask(
    userId: string,
    id: string,
    asked: Submit,
    now: Date,
    expected?: string,
    viaClaude = false,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(userId, now, expected, (tx, actor) =>
      submitTask(tx, actor, id, asked, now, viaClaude),
    );
  }

  /**
   * Approves a task in review (`tasks.ts`, story 3.5), for its reviewer or a lead who did not do
   * the work, in one transaction: it is done, its holder is credited its XP and told, and a fast
   * review earns the reviewer theirs. Nothing for anybody else.
   */
  async approveTask(
    userId: string,
    id: string,
    now: Date,
    expected?: string,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(userId, now, expected, (tx, actor) => {
      const result = approveTask(tx, actor, id, now);
      if (
        result &&
        !('refused' in result) &&
        result.state === 'done' &&
        !this.#isOneOnOneTask(tx, id)
      ) {
        const who = (result.holder?.name ?? '').trim() || 'a member';
        enqueueSlackUpdate(
          tx,
          'taskCompleted',
          `Task completed: “${result.title}” (finished by ${who}).`,
          now,
        );
      }
      return result;
    });
  }

  /**
   * Sends a task in review back to its holder with a comment (`tasks.ts`, story 3.5), for its
   * reviewer or a lead who did not do the work, in one transaction: it is in progress again, the
   * comment is kept with it and the holder is told. Nothing for anybody else.
   */
  async sendBackTask(
    userId: string,
    id: string,
    comment: string,
    now: Date,
    expected?: string,
  ): Promise<TaskAnswer | 'member-changed'> {
    return this.#moveTask(userId, now, expected, (tx, actor) =>
      sendBackTask(tx, actor, id, comment, now),
    );
  }

  /**
   * A task's activity (`comments.ts`, story 3.6): what happened to it and every comment on it, in
   * order, for one of the chapter's members, and nothing for anybody else. A task off the board is
   * no task here.
   */
  activityFor(
    userId: string,
    taskId: string,
    expected?: string,
  ): Activity | { refused: 'noTask' } | null | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expected !== undefined && actor.id !== expected) return null;
      return actor && activityFor(tx, taskId);
    });
  }

  /**
   * Writes a comment on a task on the board (`comments.ts`), for any member here, in one
   * transaction: whoever it mentions is told, and the chapter's open tabs hear that the task
   * changed. Nothing for anybody else.
   */
  async addComment(
    userId: string,
    taskId: string,
    body: string,
    now: Date,
    expected?: string,
    viaClaude = false,
  ): Promise<CommentAnswer | 'member-changed'> {
    return this.#commented(
      await this.#write(userId, now, (tx, actor) =>
        expected === undefined || actor.id === expected
          ? addComment(tx, actor, taskId, body, now, viaClaude)
          : ('member-changed' as const),
      ),
    );
  }

  /** Changes a comment, for its author alone (`comments.ts`), in one transaction. Nothing for anybody else. */
  async changeComment(
    userId: string,
    taskId: string,
    commentId: string,
    body: string,
    now: Date,
    expected?: string,
  ): Promise<CommentAnswer | 'member-changed'> {
    return this.#commented(
      await this.#write(userId, now, (tx, actor) =>
        expected === undefined || actor.id === expected
          ? changeComment(tx, actor, taskId, commentId, body, now)
          : ('member-changed' as const),
      ),
    );
  }

  /**
   * Deletes a comment, for its author or a lead (`comments.ts`, answer A40), in one transaction,
   * with the history's entry for a lead's deletion of another's. Nothing for anybody else.
   */
  async deleteComment(
    userId: string,
    taskId: string,
    commentId: string,
    now: Date,
    expected?: string,
  ): Promise<true | { refused: 'noTask' } | 'member-changed' | undefined> {
    return this.#commented(
      await this.#write(userId, now, (tx, actor) =>
        expected === undefined || actor.id === expected
          ? deleteComment(tx, actor, taskId, commentId, now)
          : ('member-changed' as const),
      ),
    );
  }

  /** Tells the open tabs that a task changed when a comment on it was written, changed or deleted: the one live word, as a move says it. */
  #commented<Answer extends object | true | 'member-changed' | undefined>(answer: Answer): Answer {
    if (answer && answer !== 'member-changed' && (answer === true || !('refused' in answer)))
      this.broadcast(liveEvents.tasks);
    return answer;
  }

  /**
   * Keeps a task's words as a template (`templates.ts`, story 3.8), in one transaction, for a
   * member who may publish, and nothing for anybody else. No task changed, so the open tabs are
   * told nothing: the form asks for the templates anew when it needs them.
   */
  saveTemplate(userId: string, asked: NewTemplate, now: Date): TemplateAnswer {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      return actor && saveTemplate(tx, actor, asked, now);
    });
  }

  /** Deletes a template (`templates.ts`), for a member who may publish, and nothing for anybody else. The tasks made from it stand as they are. */
  deleteTemplate(userId: string, id: string): true | { refused: 'noTemplate' } | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      return actor && deleteTemplate(tx, actor, id);
    });
  }

  /** The chapter's finished work and the member's own XP (`xp.ts`), and nothing for anybody else. */
  feedFor(
    userId: string,
    before?: string,
    expected?: string,
  ): Feed | FeedPage | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && expected !== actor.id) return 'member-changed';
      const page = feedFor(tx, actor.id, before);
      return before ? page : { ...page, ...awardsFor(tx, actor.id) };
    });
  }

  /**
   * A member's own XP history (story 8.1, `xp.ts`): who asks is an active member here, in the tab
   * that was opened as them, and is told their own ledger and nobody else's.
   */
  xpHistoryFor(userId: string, before?: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && expected !== actor.id) return 'member-changed' as const;
      return historyFor(tx, actor.id, before);
    });
  }

  /**
   * A lead's correction of another member's XP, by the one permissions function and the server's
   * clock. No tab is told: the member reads it in their own history, and nobody else is told it.
   */
  correctXp(userId: string, memberId: string, id: string, asked: XpCorrection, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && expected !== actor.id) return 'member-changed' as const;
      if (!can(actor, 'correct-xp', { member: memberId })) return 'not-allowed' as const;
      return correctXp(tx, actor, memberId, id, asked, clock.now());
    });
  }

  feedbackFor(userId: string, id: string, action: FeedbackAction, expected?: string) {
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && expected !== actor.id)
        return { answer: 'member-changed' as const };
      const answer = feedbackFor(tx, actor.id, id, action, clock.now());
      return {
        answer,
        recipient: action !== 'read' && answer ? feedbackSubject(tx, id)?.member : undefined,
      };
    });
    if (result?.recipient) this.#notifyTabs(result.recipient);
    return result?.answer;
  }

  /** Local examples of the two publication kinds with no scheduled event behind them. */
  samplePublications(userId: string) {
    if (this.env.ENVIRONMENT !== 'local') return false;
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return false;
      const shared = { memberId: actor.id, publishedAt: clock.now() };
      tx.insert(publications)
        .values([
          { ...shared, id: 'agenda', kind: 'session', title: 'Agenda ready', body: 'Agenda sent.' },
          { ...shared, id: 'coffee', kind: 'event', title: 'Coffee hour', body: 'Meet the hosts.' },
        ])
        .onConflictDoNothing()
        .run();
      return true;
    });
  }

  /** Local seed fixture for an isolated chapter, owned by the active member who asks. */
  crewWorkshop(userId: string, now: Date) {
    if (this.env.ENVIRONMENT !== 'local') return false;
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return false;
      tx.insert(events)
        .values({
          id: 'crew-workshop',
          approvedBudgetMinor: 20000,
          ownerId: actor.id,
          title: 'Crew workshop',
          description: 'Plan a chapter workshop together.',
          location: 'Commons',
          audience: 'Chapter members',
          startsAt: now,
          endsAt: new Date(now.getTime() + 3600000),
          publishedAt: now,
          capacity: 12,
        })
        .onConflictDoNothing()
        .run();
      return true;
    });
  }

  crewFor(userId: string, id: string, request?: string | CrewChange) {
    const change = typeof request === 'string' ? undefined : request;
    const expected = typeof request === 'string' ? request : change?.expectedMember;
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return;
      if (expected !== undefined && actor.id !== expected) return 'identity' as const;
      if (!actor.name) return;
      return eventCrew(tx, actor, id, change);
    });
    if (
      (change?.kind === 'attendance' || change?.kind === 'wrap') &&
      result &&
      typeof result !== 'string'
    )
      this.broadcast(change.kind === 'wrap' ? liveEvents.eventProgress : liveEvents.events);
    if (change?.kind === 'checklist' && result && typeof result !== 'string')
      this.broadcast(liveEvents.tasks);
    return result;
  }

  proposalsFor(userId: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return proposalsFor(tx, actor.id);
    });
  }

  proposalFor(userId: string, id: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return proposalFor(tx, actor.id, id);
    });
  }

  submitProposal(userId: string, input: NewProposal) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      return actor && submitProposal(tx, actor.id, input, clock.now());
    });
  }

  /**
   * A reading of the chapter's focus for one member (story 7.1, `focus.ts`), or a change to what
   * only they are ever told, their goal: who asks is an active member here, and the tab that asks
   * was opened as that member. The time is the server's one clock.
   */
  #focus<Answer>(
    userId: string,
    expected: string | undefined,
    act: (tx: Transaction, memberId: string, now: Date) => Answer,
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return act(tx, actor.id, clock.now());
    });
  }

  focusFor(userId: string, expected?: string) {
    return this.#focus(userId, expected, focusFor);
  }

  /** Who else in the chapter is working now, for one of its members (story 7.3, `working.ts`). */
  workingNow(userId: string, expected?: string) {
    return this.#focus(userId, expected, workingNow);
  }

  /** A member's own week, day by day, with the week before (story 7.4, `week.ts`). */
  weekFor(userId: string, expected?: string) {
    return this.#focus(userId, expected, weekFor);
  }

  /** A member's Home at-a-glance snapshot (story 4.3, `home.ts`). */
  homeFor(userId: string, expected?: string) {
    return this.#focus(userId, expected, homeFor);
  }

  /** Sets a member's own weekly goal, and answers their week. Nobody else is told, and no tab. */
  setFocusGoal(userId: string, hours: number, expected?: string) {
    return this.#focus(userId, expected, (tx, memberId, now) => setGoal(tx, memberId, hours, now));
  }

  /** Rank, the week's board, as one member is told it (story 8.2, `rank.ts`). */
  rankFor(userId: string, expected?: string) {
    return this.#focus(userId, expected, rankFor);
  }

  /** A member's own level, streak and milestones (story 8.3, `progress.ts`), told to them alone. */
  progressFor(userId: string, expected?: string) {
    return this.#focus(userId, expected, progressFor);
  }

  /** A member's own choice about Rank, and Rank as they are told it after it. No tab is told. */
  chooseRank(userId: string, takingPart: boolean, expected?: string) {
    return this.#focus(userId, expected, (tx, memberId, now) =>
      chooseRank(tx, memberId, takingPart, now),
    );
  }

  /**
   * A lead's start of a season of Rank, or end of one (story 8.4, `seasons.ts`), by the one
   * permissions function and the server's clock, answered with Rank as the lead is told it after
   * it, or why it was refused. No tab is told: Rank is read when it is opened.
   */
  #season(
    userId: string,
    expected: string | undefined,
    act: (tx: Transaction, now: Date) => boolean | { refused: SeasonRefusal },
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      if (!can(actor, 'run-seasons')) return 'not-allowed' as const;
      const now = clock.now();
      const answer = act(tx, now);
      if (answer === false) return undefined;
      return answer === true ? rankFor(tx, actor.id, now) : answer;
    });
  }

  startSeason(userId: string, asked: NewSeason, expected?: string) {
    return this.#season(userId, expected, (tx, now) => startSeason(tx, asked, now) ?? true);
  }

  /** Nothing where the chapter has no season of that id. */
  endSeason(userId: string, id: string, expected?: string) {
    return this.#season(userId, expected, (tx, now) => endSeason(tx, id, now));
  }

  /**
   * The Perks page, or a change to it (story 8.5, `perks.ts`), for an active member of the tab
   * that asks, by the server's clock, answered with the page as they are told it after it, or why
   * it was refused. Who may list or confirm a perk is `can`'s, which `perks.ts` and this ask. No
   * tab is told: the page is read when it is opened.
   */
  #perks(
    userId: string,
    expected: string | undefined,
    act?: (
      tx: Transaction,
      actor: typeof members.$inferSelect,
      now: Date,
    ) => boolean | PerkRefusal | 'not-allowed',
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      const now = clock.now();
      const answer = act?.(tx, actor, now) ?? true;
      if (answer === false) return undefined;
      if (answer === 'not-allowed') return answer;
      return answer === true ? perksFor(tx, actor, now) : { refused: answer };
    });
  }

  perksFor(userId: string, expected?: string) {
    return this.#perks(userId, expected);
  }

  listPerk(userId: string, asked: NewPerk, expected?: string) {
    return this.#perks(userId, expected, (tx, actor, now) =>
      can(actor, 'offer-perks') ? (listPerk(tx, actor, asked, now) ?? true) : 'not-allowed',
    );
  }

  /** Nothing where the chapter has no perk of that id. */
  askForPerk(userId: string, perkId: string, expected?: string) {
    return this.#perks(userId, expected, (tx, actor, now) => askForPerk(tx, actor, perkId, now));
  }

  /** Nothing where the chapter has no request of that id from an active member. */
  confirmPerk(userId: string, requestId: string, expected?: string) {
    return this.#perks(userId, expected, (tx, actor, now) =>
      confirmPerk(tx, actor, requestId, now),
    );
  }

  #opportunities(
    userId: string,
    expected: string | undefined,
    act?: (
      tx: Transaction,
      actor: typeof members.$inferSelect,
      now: Date,
    ) => boolean | OpportunityRefusal | 'not-allowed',
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      const now = clock.now();
      const answer = act?.(tx, actor, now) ?? true;
      if (answer === false) return undefined;
      if (answer === 'not-allowed') return answer;
      return answer === true ? opportunitiesFor(tx, actor, now) : { refused: answer };
    });
  }

  opportunitiesFor(userId: string, expected?: string) {
    return this.#opportunities(userId, expected);
  }

  postOpportunity(userId: string, asked: NewOpportunity, expected?: string) {
    return this.#opportunities(
      userId,
      expected,
      (tx, actor, now) => postOpportunity(tx, actor, asked, now) ?? true,
    );
  }

  setOpportunitySaved(userId: string, opportunityId: string, saved: boolean, expected?: string) {
    return this.#opportunities(userId, expected, (tx, actor, now) =>
      setOpportunitySaved(tx, actor, opportunityId, saved, now),
    );
  }

  #partners<Result>(
    userId: string,
    expected: string | undefined,
    act: (tx: Transaction, actor: typeof members.$inferSelect, now: Date) => Result,
  ): Result | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return act(tx, actor, clock.now());
    });
  }

  async #partnersWrite<Result>(
    userId: string,
    expected: string | undefined,
    act: (tx: Transaction, actor: typeof members.$inferSelect, now: Date) => Result,
  ): Promise<Result | 'member-changed' | undefined> {
    const now = clock.now();
    const [answer, nudged] = this.#withNotices(now, (tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return [undefined, undefined] as const;
      if (expected !== undefined && actor.id !== expected)
        return ['member-changed' as const, undefined] as const;
      return [act(tx, actor, now), this.#pass(tx, now, false)] as const;
    });
    if (nudged) await this.#woken(nudged, now);
    return answer;
  }

  partnersFor(userId: string, expected?: string) {
    return this.#partners(userId, expected, (tx, actor, now) => partnersListFor(tx, actor, now));
  }

  partnerFor(userId: string, partnerId: string, expected?: string) {
    return this.#partners(userId, expected, (tx, actor, now) =>
      partnerDetailFor(tx, actor, partnerId, now),
    );
  }

  createPartner(userId: string, asked: NewPartner, expected?: string) {
    return this.#partnersWrite(userId, expected, (tx, actor, now) =>
      createPartner(tx, actor, asked, now),
    );
  }

  updatePartner(userId: string, partnerId: string, change: PartnerChange, expected?: string) {
    return this.#partnersWrite(userId, expected, (tx, actor, now) =>
      updatePartner(tx, actor, partnerId, change, now),
    );
  }

  addPartnerContact(
    userId: string,
    partnerId: string,
    asked: AddPartnerContact,
    expected?: string,
  ) {
    return this.#partners(userId, expected, (tx, actor, now) =>
      addPartnerContact(tx, actor, partnerId, asked, now),
    );
  }

  deletePartnerContact(userId: string, partnerId: string, contactId: string, expected?: string) {
    return this.#partners(userId, expected, (tx, actor, now) =>
      deletePartnerContact(tx, actor, partnerId, contactId, now),
    );
  }

  addPartnerContactLog(
    userId: string,
    partnerId: string,
    asked: AddPartnerContactLog,
    expected?: string,
  ) {
    return this.#partners(userId, expected, (tx, actor, now) =>
      addPartnerContactLog(tx, actor, partnerId, asked, now),
    );
  }

  importPartners(userId: string, asked: ImportPartners, expected?: string) {
    return this.#partnersWrite(userId, expected, (tx, actor, now) =>
      importPartners(tx, actor, asked, now),
    );
  }

  #appFeedback(
    userId: string,
    expected: string | undefined,
    act?: (
      tx: Transaction,
      actor: typeof members.$inferSelect,
      now: Date,
    ) => FeedbackRefusal | 'not-allowed' | undefined,
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      const now = clock.now();
      const refused = act?.(tx, actor, now);
      if (refused === 'not-allowed') return refused;
      return refused ? { refused } : ownFeedbackFor(tx, actor);
    });
  }

  ownFeedbackFor(userId: string, expected?: string) {
    return this.#appFeedback(userId, expected);
  }

  sendFeedback(userId: string, asked: NewFeedback, expected?: string) {
    return this.#appFeedback(userId, expected, (tx, actor, now) =>
      sendFeedback(tx, actor, asked, now),
    );
  }

  leadFeedbackFor(userId: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return leadFeedbackFor(tx, actor);
    });
  }

  handleFeedback(userId: string, id: string, asked: HandleFeedback, expected?: string) {
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return handleFeedback(tx, actor, id, asked, clock.now());
    });
    if (
      result &&
      typeof result === 'object' &&
      'notifyMemberId' in result &&
      result.notifyMemberId
    ) {
      this.#notifyTabs(result.notifyMemberId);
    }
    return result && typeof result === 'object' && 'list' in result ? result.list : result;
  }

  async passFeedbackToMaintainers(
    userId: string,
    id: string,
    chapterName: string,
    expected?: string,
  ) {
    const now = clock.now();
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return passFeedbackToMaintainers(tx, actor, id, chapterName, now);
    });
    if (result && typeof result === 'object' && result.handoff) {
      await this.#wakeForMaintainerFeedback(result.handoff.id, now);
    }
    return result;
  }

  /** Confirms that a passed feedback handoff reached maintainers (outbox or Resend), clearing its alarm retry. */
  async confirmMaintainerFeedbackDelivered(
    userId: string,
    id: string,
    now: Date = clock.now(),
  ): Promise<boolean> {
    const allowed = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor || !can(actor, 'handle-feedback')) return false;
      confirmMaintainerFeedbackDelivered(tx, id, now);
      return true;
    });
    if (!allowed) return false;
    this.ctx.storage.kv.delete(maintainerFeedbackRetryKey(id));
    await this.#woken(
      this.#withNotices(now, (tx) => this.#pass(tx, now)),
      now,
    );
    return true;
  }

  /** Stops background alarm retries for one feedback item when delivery is skipped or permanently refused. */
  async stopMaintainerFeedbackRetry(
    userId: string,
    id: string,
    now: Date = clock.now(),
  ): Promise<boolean> {
    const allowed = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      return actor !== undefined && can(actor, 'handle-feedback');
    });
    if (!allowed) return false;
    this.#recordMaintainerFeedbackFailure(id, true, now);
    await this.#woken(
      this.#withNotices(now, (tx) => this.#pass(tx, now)),
      now,
    );
    return true;
  }

  /**
   * The signed-in member's own Growth contribution record (story 9.1), bound to the member the
   * tab opened as (`expected`, `'member-changed'` otherwise).
   */
  recordFor(userId: string, chapterName: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return ownRecordFor(tx, actor, chapterName);
    });
  }

  /** Rewrites or hides one line in the member's own Growth record. */
  updateRecordEntry(
    userId: string,
    chapterName: string,
    change: RecordEntryChange,
    expected?: string,
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return updateRecordEntry(tx, actor, chapterName, change, clock.now());
    });
  }

  /** Shares or stops sharing the member's own Growth record with a chapter lead. */
  setRecordShare(
    userId: string,
    chapterName: string,
    leadId: string,
    shared: boolean,
    expected?: string,
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return setRecordShare(tx, actor, chapterName, leadId, shared, clock.now());
    });
  }

  /**
   * Season goals (story 9.2, `goals.ts`) for an active member of the tab that asks, by the
   * server's clock, answered with the goals payload after the change, or why it was refused.
   */
  #goals(
    userId: string,
    expected: string | undefined,
    act?: (tx: Transaction, actor: typeof members.$inferSelect, now: Date) => boolean | GoalRefusal,
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      const now = clock.now();
      const answer = act?.(tx, actor, now) ?? true;
      if (answer === false) return undefined;
      return answer === true ? goalsFor(tx, actor, now) : { refused: answer };
    });
  }

  goalsFor(userId: string, expected?: string) {
    return this.#goals(userId, expected);
  }

  createGoal(userId: string, asked: NewGoal, expected?: string) {
    return this.#goals(
      userId,
      expected,
      (tx, actor, now) => createGoal(tx, actor, asked, now) ?? true,
    );
  }

  updateGoal(userId: string, goalId: string, change: UpdateGoal, expected?: string) {
    return this.#goals(userId, expected, (tx, actor, now) =>
      updateGoal(tx, actor, goalId, change, now),
    );
  }

  deleteGoal(userId: string, goalId: string, expected?: string) {
    return this.#goals(userId, expected, (tx, actor) => deleteGoal(tx, actor, goalId));
  }

  linkGoalTask(userId: string, goalId: string, taskId: string, expected?: string) {
    return this.#goals(userId, expected, (tx, actor, now) =>
      linkGoalTask(tx, actor, goalId, taskId, now),
    );
  }

  unlinkGoalTask(userId: string, goalId: string, taskId: string, expected?: string) {
    return this.#goals(userId, expected, (tx, actor) => unlinkGoalTask(tx, actor, goalId, taskId));
  }

  /** Reads another member's shared record only when `can(..., 'view-record')` allows it. */
  sharedRecordFor(userId: string, targetMemberId: string, chapterName: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return sharedRecordFor(tx, actor, targetMemberId, chapterName);
    });
  }

  /**
   * 1:1s (story 9.3, `one-on-ones.ts`): strictly private to the two participants alone. Every
   * read and write verifies active membership and `expected` member binding (412 otherwise).
   */
  #oneOnOne<T>(
    userId: string,
    expected: string | undefined,
    act: (tx: Transaction, actor: typeof members.$inferSelect, now: Date) => T,
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return act(tx, actor, clock.now());
    });
  }

  oneOnOnesFor(userId: string, expected?: string) {
    return this.#oneOnOne(userId, expected, (tx, actor) => oneOnOnesFor(tx, actor));
  }

  oneOnOneFor(userId: string, id: string, expected?: string) {
    return this.#oneOnOne(userId, expected, (tx, actor) => oneOnOneDetailFor(tx, actor, id));
  }

  planOneOnOne(userId: string, asked: NewOneOnOne, expected?: string) {
    return this.#oneOnOne(userId, expected, (tx, actor, now) =>
      planOneOnOne(tx, actor, asked, now),
    );
  }

  updateOneOnOne(userId: string, id: string, change: OneOnOneChange, expected?: string) {
    return this.#oneOnOne(userId, expected, (tx, actor, now) =>
      updateOneOnOne(tx, actor, id, change, now),
    );
  }

  addOneOnOneActionItem(
    userId: string,
    id: string,
    asked: NewOneOnOneActionItem,
    expected?: string,
  ) {
    return this.#oneOnOne(userId, expected, (tx, actor, now) =>
      addOneOnOneActionItem(tx, actor, id, asked, now),
    );
  }

  removeOneOnOneActionItem(userId: string, id: string, itemId: string, expected?: string) {
    return this.#oneOnOne(userId, expected, (tx, actor, now) =>
      removeOneOnOneActionItem(tx, actor, id, itemId, now),
    );
  }

  async turnActionItemIntoTask(
    userId: string,
    id: string,
    itemId: string,
    asked: ActionItemToTask,
    expected?: string,
  ) {
    const now = clock.now();
    let answer;
    try {
      answer = await this.#write(userId, now, (tx, actor) =>
        expected === undefined || expected === actor.id
          ? turnActionItemIntoTask(tx, actor, id, itemId, asked, now)
          : ('member-changed' as const),
      );
    } catch (error) {
      if (error instanceof OneOnOneRollback) return { refused: error.refused };
      throw error;
    }
    if (!answer || answer === 'member-changed' || 'refused' in answer) return answer;
    if (answer.onBoard) this.broadcast(liveEvents.tasks);
    return answer.detail;
  }

  /**
   * A change to a member's own session, in one transaction with the store's pass (`#write`), which
   * moves the alarm to the moment a listed session's time next runs out. The chapter's tabs are
   * told when the change put the member among who is working now or took them out (story 7.3),
   * and only then: a hidden member's session says nothing to anybody.
   */
  async #changeFocus<Answer>(
    userId: string,
    expected: string | undefined,
    act: (tx: Transaction, memberId: string, now: Date) => Answer,
  ) {
    const now = clock.now();
    const changed = await this.#write(userId, now, (tx, actor) =>
      expected !== undefined && actor.id !== expected
        ? ('member-changed' as const)
        : relisting(tx, actor.id, now, () => act(tx, actor.id, now)),
    );
    if (changed === undefined || changed === 'member-changed') return changed;
    if (changed.relisted) this.broadcast(liveEvents.working);
    return changed.answer;
  }

  startFocus(userId: string, input: StartFocus, expected?: string) {
    return this.#changeFocus(userId, expected, (tx, memberId, now) =>
      startFocus(tx, memberId, input, now),
    );
  }

  moveFocus(userId: string, id: string, move: 'pause' | 'resume', expected?: string) {
    return this.#changeFocus(userId, expected, (tx, memberId, now) =>
      moveFocus(tx, memberId, id, move, now),
    );
  }

  endFocus(userId: string, id: string, input: EndFocus, expected?: string) {
    return this.#changeFocus(userId, expected, (tx, memberId, now) =>
      endFocus(tx, memberId, id, input, now),
    );
  }

  /**
   * Lets minutes pass for the caller's own session, for the local app's browser tests (story
   * 7.1). In the local app alone: anywhere else it refuses, whatever route led here. Whether
   * there was a session of theirs to age.
   */
  async sessionMinutesPass(userId: string, minutes: number): Promise<boolean> {
    if (this.env.ENVIRONMENT !== 'local') {
      throw new Error('Minutes pass by hand in the local app only.');
    }
    const passed = await this.#changeFocus(userId, undefined, (tx, memberId) =>
      sessionMinutesPass(tx, memberId, minutes),
    );
    return passed === true;
  }

  planning(userId: string, desk: Desk, id?: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return;
      if (expected !== undefined && expected !== actor.id) return 'member-changed' as const;
      if (!id) return planningList(tx, actor, desk);
      return desk === 'proposal-reviews' ? reviewFor(tx, actor, id) : draftFor(tx, actor, id);
    });
  }

  decideProposal(userId: string, id: string, input: Decision) {
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return;
      const answer = decide(tx, actor, id, input, clock.now());
      const recipient =
        answer === 'saved' &&
        tx.select({ id: proposals.proposerId }).from(proposals).where(eq(proposals.id, id)).get();
      return { answer, recipient };
    });
    if (result?.recipient) this.#notifyTabs(result.recipient.id, liveEvents.proposals);
    return result?.answer;
  }

  createEventDraft(userId: string, input: CreateDraft) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      return actor && createDraft(tx, actor, input, clock.now());
    });
  }

  async editEventDraft(userId: string, id: string, input: EditDraft) {
    const now = clock.now();
    const result = await this.#write(
      userId,
      now,
      (tx, actor) => {
        const wasPublished = Boolean(
          tx.select({ publishedAt: events.publishedAt }).from(events).where(eq(events.id, id)).get()
            ?.publishedAt,
        );
        const saved = editDraft(tx, actor, id, input, now);
        if (saved === 'saved' && input.publish && !wasPublished) {
          enqueueSlackUpdate(
            tx,
            'eventPublished',
            `New chapter event: “${input.title}” (${actor.name.trim() || 'A chapter lead'}).`,
            now,
          );
        }
        return saved;
      },
      input.publish,
    );
    if (result === 'saved' && input.publish) this.broadcast(liveEvents.events);
    return result;
  }

  /** A fixed, single-place published event for isolated local browser fixtures. */
  sampleEvent(userId: string, phase?: 'day' | 'closing' | 'ended' | 'later') {
    if (this.env.ENVIRONMENT !== 'local') return false;
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return false;
      const now = clock.now();
      if (phase) {
        const offset = phase === 'ended' ? -2 : phase === 'later' ? 8 : 0;
        const start = new Date(+now + offset * 3_600_000);
        const end = new Date(+start + (phase === 'closing' ? 10_000 : 3600000));
        const row = tx
          .update(events)
          .set({ startsAt: start, endsAt: end })
          .where(and(eq(events.id, 'sample-workshop'), eq(events.ownerId, actor.id)))
          .returning({ id: events.id })
          .get();
        return Boolean(row);
      }
      const start = new Date(now.getTime() + 5 * 86_400_000).setUTCHours(0, 30, 0, 0);
      tx.insert(events)
        .values({
          id: 'sample-workshop',
          ownerId: actor.id,
          title: 'Chapter workshop',
          description: 'Meet the team and share your work.',
          location: 'Commons',
          audience: 'Members',
          startsAt: new Date(start),
          endsAt: new Date(start + 3_600_000),
          publishedAt: now,
          capacity: 1,
        })
        .onConflictDoNothing()
        .run();
      return true;
    });
  }

  eventsFor(userId: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return eventsFor(tx, actor.id, clock.now());
    });
  }

  eventFor(userId: string, id: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return eventFor(tx, id, actor, clock.now());
    });
  }

  async signup(userId: string, id: string, expected: string, joined: boolean, deviceZone?: string) {
    const now = clock.now();
    const answer = await this.#write(
      userId,
      now,
      (tx, actor) =>
        actor.id === expected
          ? setSignup(tx, id, actor, joined, now, deviceZone)
          : ('member-changed' as const),
      true,
    );
    if (answer && typeof answer !== 'string') this.broadcast(liveEvents.events);
    return answer;
  }

  publicationFor(
    userId: string,
    id: string,
    expected?: string,
  ): Publication | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return publicationFor(tx, id, actor.id);
    });
  }

  /** What a member has been told (`notifications.ts`): their own, newest first, and nothing for anybody else. */
  notificationsFor(userId: string, unread = false, expected?: string): Notifications | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor || (expected !== undefined && actor.id !== expected)) return;
      return notificationsFor(tx, actor, unread);
    });
  }

  mailPreferences(userId: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor || (expected !== undefined && actor.id !== expected)) return;
      return preferences(tx, actor.id);
    });
  }

  async changeMailPreference(userId: string, kind: MailKind, enabled: boolean, expected?: string) {
    const actor = this.#db
      .select({ id: members.id })
      .from(members)
      .where(activeMember(userId))
      .get();
    if (!actor || (expected !== undefined && actor.id !== expected)) return;
    const chapterId = this.ctx.id.name;
    if (!chapterId) throw new Error('Missing chapter identity');
    const intent = await requestMailPreference(this.env, chapterId, userId, kind, enabled);
    const saved = await this.applyMailPreference(userId, kind, enabled, intent.id);
    if (saved) await acknowledgeMailPreference(this.env, intent);
    return saved;
  }

  async applyMailPreference(userId: string, kind: MailKind, enabled: boolean, generation: number) {
    return this.#write(userId, clock.now(), (tx, actor) => {
      const previous = tx
        .select()
        .from(mailPreferenceRevisions)
        .where(
          and(
            eq(mailPreferenceRevisions.memberId, actor.id),
            eq(mailPreferenceRevisions.kind, kind),
          ),
        )
        .get();
      if (generation > (previous?.generation ?? 0)) {
        setPreference(tx, actor.id, kind, enabled);
        tx.insert(mailPreferenceRevisions)
          .values({ memberId: actor.id, kind, generation })
          .onConflictDoUpdate({
            target: [mailPreferenceRevisions.memberId, mailPreferenceRevisions.kind],
            set: { generation },
          })
          .run();
      }
      return preferences(tx, actor.id);
    });
  }

  unreadCount(userId: string, expected?: string): number | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor || (expected !== undefined && actor.id !== expected)) return undefined;
      return (
        (tx
          .select({ n: count() })
          .from(playbookSuggestions)
          .where(
            and(eq(playbookSuggestions.recipient, actor.id), eq(playbookSuggestions.read, false)),
          )
          .get()?.n ?? 0) +
        unreadFeedbackCount(tx, actor.id) +
        unreadFeedbackStatusCount(tx, actor.id) +
        unreadPartnerReminderCount(tx, actor) +
        (tx
          .select({ n: count() })
          .from(eventReminders)
          .where(
            and(
              eq(eventReminders.memberId, actor.id),
              eq(eventReminders.read, false),
              currentEventReminder(),
            ),
          )
          .get()?.n ?? 0) +
        (tx
          .select({ n: count() })
          .from(notifications)
          .where(and(eq(notifications.memberId, actor.id), eq(notifications.read, false)))
          .get()?.n ?? 0)
      );
    });
  }

  openNotification(userId: string, id: string, expectedMember: string) {
    const found = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (actor.id !== expectedMember) return 'member-changed' as const;
      if (id.startsWith('partner:')) {
        const subject = openPartnerReminder(tx, actor, id.slice('partner:'.length));
        return subject && { subject, recipient: actor.id };
      }
      if (id.startsWith('event:')) {
        const [notice] = tx
          .update(eventReminders)
          .set({ read: true })
          .where(
            and(
              eq(eventReminders.memberId, actor.id),
              eq(eventReminders.id, id.slice(6)),
              currentEventReminder(),
            ),
          )
          .returning({ id: eventReminders.eventId })
          .all();
        return (
          notice && {
            subject: { kind: 'scheduled-event' as const, id: notice.id },
            recipient: actor.id,
          }
        );
      }
      if (id.startsWith('guide:')) {
        const [notice] = tx
          .update(playbookSuggestions)
          .set({ read: true })
          .where(
            and(
              eq(playbookSuggestions.recipient, actor.id),
              eq(playbookSuggestions.id, id.slice('guide:'.length)),
            ),
          )
          .returning({ id: playbookSuggestions.guideId })
          .all();
        return (
          notice && { subject: { kind: 'playbook' as const, id: notice.id }, recipient: actor.id }
        );
      }
      if (id.startsWith('feed:')) {
        const subject = openFeedbackNotice(tx, actor.id, id.slice('feed:'.length));
        return subject && { subject, recipient: actor.id };
      }
      if (id.startsWith('feedback:')) {
        const subject = openFeedbackStatusNotice(tx, actor.id, id.slice('feedback:'.length));
        return subject && { subject, recipient: actor.id };
      }
      const [notice] = tx
        .update(notifications)
        .set({ read: true })
        .where(and(eq(notifications.memberId, actor.id), eq(notifications.id, id)))
        .returning({ task: notifications.taskId, recipient: notifications.memberId })
        .all();
      return (
        notice && {
          subject: { kind: 'task' as const, id: notice.task },
          recipient: notice.recipient,
        }
      );
    });
    if (found === 'member-changed') return found;
    if (found) this.#notifyTabs(found.recipient);
    return found?.subject;
  }

  /**
   * The chapter's settings with their history (`settings.ts`), for a member who may change them,
   * by the one permissions function, and nothing for anybody else. `startedAs` is the chapter's
   * name as the directory has it: its name while the chapter keeps no settings of its own.
   */
  settingsFor(userId: string, startedAs: string, expectedMember?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return;
      if (expectedMember !== undefined && actor.id !== expectedMember)
        return 'member-changed' as const;
      if (!can(actor, 'change-settings')) return;
      const data = settingsWithHistory(tx, startedAs);
      return expectedMember === undefined ? data : { ...data, memberId: actor.id };
    });
  }

  /**
   * Changes settings and lists each change in the history, in one transaction, for a member who
   * may (`settings.ts`): nothing for anybody else. Answers the settings and their history as they
   * are then, or why the change was not made.
   */
  changeSettings(
    userId: string,
    change: SettingsChange,
    startedAs: string,
    now: Date,
    expectedMember?: string,
  ): Promise<SettingsChanged | SettingsRefused | 'actor-required' | 'member-changed' | undefined> {
    // The actor, settings version and history entry all belong to this one transaction.
    return this.#write(
      userId,
      now,
      (tx, actor) => {
        if (expectedMember !== undefined && expectedMember !== actor.id)
          return 'member-changed' as const;
        if (!can(actor, 'change-settings')) return;
        if (expectedMember === undefined && ('currency' in change || 'budgetLimitMinor' in change))
          return 'actor-required' as const;
        const result = changeSettings(tx, actor.id, change, startedAs, now);
        return expectedMember !== undefined && !('refused' in result)
          ? { ...result, memberId: actor.id }
          : result;
      },
      change.timeZone !== undefined,
      (answer) => {
        if (
          answer &&
          typeof answer === 'object' &&
          'changed' in answer &&
          answer.changed.includes('timeZone')
        )
          this.broadcast(liveEvents.events);
      },
    );
  }

  /**
   * The chapter's name as a lead last set it, whoever asks: for the route that has just had a
   * change allowed by `changeSettings`, to make the directory say the same. Never for anything a
   * person is shown.
   */
  nameKept(): string | undefined {
    return this.#db.transaction(nameKept);
  }

  /**
   * Where one member's membership stands, named by their id, whoever asks: for the route that has
   * just had a change of it allowed by `changeMember`, to make the directory say the same. Never
   * for anything a person is shown, which goes through `personFor` and its asker.
   */
  standingOf(memberId: string): (typeof memberStatuses)[number] | undefined {
    const { status } = members;
    return this.#db.select({ status }).from(members).where(eq(members.id, memberId)).get()?.status;
  }

  /** A photo by its name, of a member who can open the chapter, for a member here, and for nobody else. */
  photoFor(actor: string, photoId: string): ArrayBuffer | undefined {
    if (!this.memberOf(actor)) return undefined;
    // Only an active member's: a paused member's photo is served to nobody, whoever kept its address.
    const { jpeg } = photos;
    const owned = and(eq(photos.id, photoId), isActive);
    const kept = this.#db
      .select({ jpeg })
      .from(photos)
      .innerJoin(members, eq(members.id, photos.memberId))
      .where(owned);
    return kept.get()?.jpeg;
  }

  /** Only the member sees their checklist. */
  onboardingFor(userId: string, expectedMember?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expectedMember !== undefined && actor.id !== expectedMember) return null;
      return actor && checklist(tx, actor.id);
    });
  }

  async manageOnboarding(userId: string, now: Date, change?: ChecklistChange) {
    if (!this.#db.transaction((tx) => this.#may(tx, userId, 'manage-onboarding'))) return undefined;
    const chapterId = this.ctx.id.name;
    if (!chapterId) throw new Error('Missing chapter identity');
    const connections = await connectionDates(this.env, chapterId);
    const newlyConnected: string[] = [];
    const report = this.#db.transaction((tx) => {
      if (!this.#may(tx, userId, 'manage-onboarding')) return undefined;
      for (const connection of connections) {
        const member = this.#actor(tx, connection.userId);
        if (member && reconcileConnection(tx, member.id, new Date(connection.at), now)) {
          newlyConnected.push(member.id);
        }
      }
      return manageOnboarding(tx, now, change);
    });
    // A changed checklist already reaches every open Home. A report read only wakes new marks.
    if (change && report && report !== 'missing') this.broadcast(liveEvents.onboarding);
    else for (const id of newlyConnected) this.#notifyTabs(id, liveEvents.onboarding);
    return report;
  }

  tickCustom(userId: string, id: string, expectedMember?: string) {
    const member = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expectedMember !== undefined && expectedMember !== actor.id)
        return { changed: true };
      return actor && tickCustom(tx, actor.id, id, clock.now()) && actor.id;
    });
    if (member && typeof member !== 'string') return 'member-changed' as const;
    if (member) this.#notifyTabs(member, liveEvents.onboarding);
    return Boolean(member);
  }

  connected(userId: string, at = clock.now()) {
    const member = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      return actor && stepDone(tx, actor.id, 'claude', at, undefined, clock.now()) && actor.id;
    });
    if (member) this.#notifyTabs(member, liveEvents.onboarding);
  }

  readPlaybook(userId: string, id: string, expected?: string) {
    const read = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expected !== undefined && actor.id !== expected) return null;
      if (
        !actor ||
        !tx.select({ id: playbooks.id }).from(playbooks).where(eq(playbooks.id, id)).get()
      )
        return false;
      return stepDone(tx, actor.id, 'welcome', clock.now(), id) ? actor.id : true;
    });
    if (read === null) return null;
    if (typeof read === 'string') this.#notifyTabs(read, liveEvents.onboarding);
    return Boolean(read);
  }

  /** Published guides belong to this store. Only an active member may read them. */
  playbooksFor(userId: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expected !== undefined && actor.id !== expected) return null;
      return actor && publishedGuides(tx, actor);
    });
  }

  guideVersions(userId: string, id: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      return can(actor, 'publish-playbooks') ? versionsOf(tx, id) : 'forbidden';
    });
  }

  async publishGuide(
    userId: string,
    id: string,
    write: { content: GuideContent; expectedMember?: string | undefined } | GuideChange,
    now: Date,
  ) {
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (write.expectedMember !== undefined && actor.id !== write.expectedMember)
        return 'member-changed';
      if (!can(actor, 'publish-playbooks')) return 'forbidden';
      return 'base' in write
        ? reviseGuide(tx, actor, id, write, now)
        : createGuide(tx, actor, id, write.content, now);
    });
    if (result === 'saved') await this.#wakeForSlack(now);
    return result;
  }

  suggestGuideChange(
    userId: string,
    guideId: string,
    id: string,
    body: string,
    now: Date,
    expectedMember?: string,
  ) {
    const result = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expectedMember !== undefined && actor.id !== expectedMember)
        return { status: 'member-changed' as const, recipients: [] };
      return suggest(tx, actor, guideId, id, body, now);
    });
    for (const recipient of result?.recipients ?? []) this.#notifyTabs(recipient);
    return result?.status;
  }

  guideSuggestions(userId: string, id: string, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (actor && expected !== undefined && actor.id !== expected) return null;
      return actor && suggestionsFor(tx, actor, id);
    });
  }

  /** Aggregate chapter health numbers (story 10.3; R23), for leads alone. */
  healthFor(
    userId: string,
    startedAs: string,
    now: Date,
    expected?: string,
  ): ChapterHealth | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      if (!can(actor, 'see-chapter-health')) return undefined;
      return chapterHealthFor(tx, actor.id, startedAs, now);
    });
  }

  /** Chapter context (time zone and today) for the lead-only Import screen (story 11.5; N4). */
  importContextFor(userId: string, startedAs: string, now: Date, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return importContextFor(tx, actor, startedAs, now);
    });
  }

  /** Chapter-local readiness preview for a members import batch (story 11.5; AC1). */
  previewMembersImport(
    userId: string,
    people: MemberImportCandidate[],
    barred: InviteRefused['refused'] = [],
    expected?: string,
  ) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return previewMembersImport(tx, actor, people, barred);
    });
  }

  /** Idempotently writes confirmed member invitations and count-only audit entry (story 11.5; AC1). */
  async commitMembersImport(
    userId: string,
    requestId: string,
    people: MemberImportCandidate[],
    now: Date,
    barred: InviteRefused['refused'] = [],
    expected?: string,
  ): Promise<CommitMembersImportResult | 'member-changed' | undefined> {
    if (!this.memberOf(userId)) return undefined;
    const fingerprint = await membersImportFingerprint(people);
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return commitMembersImport(tx, actor, requestId, fingerprint, people, now, barred);
    });
  }

  /** Rolls back a members import if writing invitation links in the directory fails. */
  rollbackMembersImport(
    userId: string,
    requestId: string,
    invitationIds: string[],
    auditId: string | null,
  ): void {
    this.#db.transaction((tx) => {
      const actor = tx.select().from(members).where(eq(members.userId, userId)).get();
      if (!actor) return;
      rollbackMembersImport(tx, actor.id, requestId, invitationIds, auditId);
    });
  }

  /** Idempotently imports past events with their dates and attendance (story 11.5; AC2). */
  async importPastEvents(
    userId: string,
    asked: Parameters<typeof importPastEvents>[2],
    now: Date,
    expected?: string,
  ) {
    if (!this.memberOf(userId)) return undefined;
    const fingerprint = await eventsImportFingerprint(asked.events);
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return importPastEvents(tx, actor, asked, fingerprint, now);
    });
  }

  /** External links attached to a visible task, playbook or event (story 11.6; R5). */
  fileLinksFor(
    userId: string,
    targetKind: FileLinkTargetKind,
    targetId: string,
    expected?: string,
  ): FileLinksAnswer {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return fileLinksFor(tx, actor, targetKind, targetId);
    });
  }

  /** Attaches a validated http(s) link to a visible task, playbook or event (story 11.6; R5). */
  attachFileLink(
    userId: string,
    targetKind: FileLinkTargetKind,
    targetId: string,
    input: NewFileLink,
    expected?: string,
  ): Promise<FileLinksAnswer> {
    const now = clock.now();
    return this.#write(userId, now, (tx, actor) => {
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return attachFileLink(tx, actor, targetKind, targetId, input, now);
    });
  }

  /** Renames an attached file link in place (story 11.6; R5). */
  renameFileLink(
    userId: string,
    linkId: string,
    input: UpdateFileLink,
    expected?: string,
  ): Promise<FileLinksAnswer> {
    const now = clock.now();
    return this.#write(userId, now, (tx, actor) => {
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return renameFileLink(tx, actor, linkId, input, now);
    });
  }

  /** Removes an attached file link (story 11.6; R5). */
  removeFileLink(userId: string, linkId: string, expected?: string): Promise<FileLinksAnswer> {
    const now = clock.now();
    return this.#write(userId, now, (tx, actor) => {
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return removeFileLink(tx, actor, linkId);
    });
  }

  /**
   * What the chapter holds, for one of its members, and nothing for anybody else. Of its tasks,
   * those on the board: a draft or a suggestion is not every member's to read (story 3.1).
   */
  contentsFor(userId: string): ChapterContents | undefined {
    if (!this.memberOf(userId)) return undefined;
    const db = this.#db;
    const steps = db.select({ title: onboardingSteps.title }).from(onboardingSteps);
    const { title, example } = tasks;
    return {
      playbooks: db
        .select({ title: playbooks.title })
        .from(playbooks)
        .orderBy(playbooks.title)
        .all(),
      onboardingSteps: steps
        .where(eq(onboardingSteps.enabled, true))
        .orderBy(onboardingSteps.position)
        .all(),
      tasks: db
        .select({ title, example })
        .from(tasks)
        .where(notInArray(tasks.state, offBoardStates))
        .orderBy(tasks.createdAt, title)
        .all(),
    };
  }

  /** Reads the chapter's Slack settings and recent posts for an active lead (story 11.4). */
  slackConfigFor(
    userId: string,
    expected?: string,
  ): SlackConfigResponse | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return slackConfigFor(tx, actor);
    });
  }

  /** Saves the chapter's Slack webhook address and/or update toggles for an active lead. */
  saveSlackConfig(
    userId: string,
    input: Omit<SlackConfigChange, 'expectedMember'>,
    now: Date,
    expected?: string,
  ): SlackConfigResponse | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return saveSlackConfig(tx, actor, input, now);
    });
  }

  /**
   * Enqueues a lead-triggered test Slack post. In local/preview outbox mode (no network I/O),
   * flushes the outbox immediately so the lead sees the recorded post; in production webhook mode,
   * wakes the DO alarm so no user request blocks on Slack.
   */
  async sendSlackTest(
    userId: string,
    chapterName: string,
    now: Date,
    expected?: string,
  ): Promise<SlackTestResponse | SlackRefused | 'member-changed' | undefined> {
    const queued = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return enqueueSlackTest(tx, actor, chapterName, now);
    });
    if (!queued || queued === 'member-changed' || 'refused' in queued) return queued;
    if (slackAdapterFor(this.env).mode === 'outbox') {
      await this.#flushSlack();
    } else {
      await this.#wakeForSlack(now);
    }
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      const config = slackConfigFor(tx, actor);
      if (!config) return undefined;
      const post = slackPostById(tx, queued.post.id) ?? queued.post;
      return { memberId: actor.id, post, config };
    });
  }

  /** Lists plain-English releases, the member's opt-in preference, and (for leads) chapter send records. */
  releasesFor(userId: string, expected?: string): ReleasesList | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return releasesFor(tx, actor);
    });
  }

  /** Reads the signed-in member's release notes email opt-in state (default OFF). */
  releasePreferenceFor(
    userId: string,
    expected?: string,
  ): ReleasePreference | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return releasePreferenceFor(tx, actor);
    });
  }

  /** Updates the signed-in member's release notes email opt-in preference. */
  setReleasePreference(
    userId: string,
    optedIn: boolean,
    now: Date,
    expected?: string,
  ): ReleasePreference | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return setReleasePreference(tx, actor, optedIn, now);
    });
  }

  /** Builds a lead-only preview of a release email with subject, body, and recipient count (no emails). */
  releasePreviewFor(
    userId: string,
    version: string,
    chapterName: string,
    expected?: string,
  ): ReleaseEmailPreview | 'member-changed' | 'not-allowed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return releasePreviewFor(tx, actor, version, chapterName);
    });
  }

  /**
   * Records a lead-confirmed release notes send in the chapter store and audit log, returning the
   * active opted-in recipients for server-side outbox delivery.
   */
  sendReleaseNotes(
    userId: string,
    version: string,
    chapterName: string,
    now: Date,
    expected?: string,
  ): PreparedReleaseSend | ReleaseRefusal | 'member-changed' | 'not-allowed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed';
      return sendReleaseNotes(tx, actor, version, chapterName, now);
    });
  }

  /** Rolls back a release notes send record when zero outbound emails were delivered. */
  rollbackReleaseNotes(userId: string, version: string, auditId: string): void {
    this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return;
      rollbackReleaseSend(tx, version, auditId);
    });
  }

  /**
   * Exports everything this chapter store holds about the signed-in active member (story 12.4, AC1).
   * Enforces `X-Expected-Member` (`member-changed` → 412) and returns nothing for non-members.
   */
  exportMyData(
    userId: string,
    chapter: ChapterMeta,
    now: Date,
    expected?: string,
  ): MemberChapterExport | 'member-changed' | undefined {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return exportMemberChapterData(tx, actor, chapter, now);
    });
  }

  /**
   * Self-deletes the signed-in member's account inside this chapter (story 12.4, AC2).
   * Refuses if they are the chapter's sole active lead (`lastLead` → 409). Otherwise scrubs PII,
   * sets their name to `"Former member"`, erases all private member records, writes a zero-PII
   * audit entry, and closes all open chapter tabs for this member.
   */
  async deleteMyAccount(
    userId: string,
    now: Date,
    expected?: string,
  ): Promise<
    | { deleted: true; memberId: string; oldEmail: string | null }
    | { refused: 'lastLead' | 'identity' }
    | undefined
  > {
    const answer = this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return { refused: 'identity' as const };
      return deleteMemberOwnAccount(tx, actor, now);
    });
    if (!answer) return undefined;
    if ('refused' in answer) return answer;
    await this.#woken(this.#withNotices(now, (tx) => this.#pass(tx, now)));
    if (answer.relisted) this.broadcast(liveEvents.working);
    this.#closeTabsOf(answer.memberId);
    if (answer.placesChanged) this.broadcast(liveEvents.events);
    return { deleted: true, memberId: answer.memberId, oldEmail: answer.oldEmail };
  }

  /**
   * Exports shared chapter content for an active chapter lead (story 12.4, AC3).
   * Returns `forbidden` for non-leads, `member-changed` on `X-Expected-Member` mismatch, and
   * `undefined` for non-members.
   */
  exportChapterData(userId: string, chapter: ChapterMeta, now: Date, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      const exported = exportChapterContent(tx, actor, chapter, now);
      return exported ?? ('forbidden' as const);
    });
  }

  /**
   * Searches tasks, playbooks, events and people within this chapter for an active member
   * (story 4.5; N9). Returns `member-changed` on `X-Expected-Member` mismatch and `undefined`
   * for strangers or paused/removed members.
   */
  searchFor(userId: string, query: string, now: Date, expected?: string) {
    return this.#db.transaction((tx) => {
      const actor = this.#actor(tx, userId);
      if (!actor) return undefined;
      if (expected !== undefined && actor.id !== expected) return 'member-changed' as const;
      return searchChapter(tx, actor, query, now);
    });
  }

  /**
   * Opens a hibernating websocket for one of the chapter's open tabs (story 3.2). The route that
   * leads here (`api/live.ts`) has checked membership and names the asker in a header the browser
   * never set (`askerHeader`, `doors.ts`): a tab of somebody who is not an active member here gets
   * 403 and no socket, whatever the directory said. The socket is tagged with the member's row, so
   * that a pause or a removal can close their tabs (`changeMember`). Nothing is told through it
   * but that something changed: a tab asks for what it shows anew, through the routes.
   */
  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response(null, { status: 426 });
    const userId = request.headers.get(askerHeader) ?? '';
    const member = this.#db.select({ id: members.id }).from(members).where(activeMember(userId));
    const here = member.get();
    if (!here) return new Response(null, { status: 403 });
    const { 0: client, 1: server } = new WebSocketPair();
    const tags = [here.id];
    if (new URL(request.url).searchParams.get('notifications') === '1')
      tags.push('bell:' + here.id);
    this.ctx.acceptWebSocket(server, tags);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** A tab that closed its socket is answered in kind, as the platform asks (its own close codes aside). */
  override webSocketClose(socket: WebSocket, code: number, reason: string): void {
    const ownCode = code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code);
    if (ownCode) socket.close(code, reason);
    else socket.close();
  }

  /** Tells every open tab of this chapter that something changed. Only this chapter's tabs are here. */
  broadcast(event: string): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState === WebSocket.OPEN) socket.send(event);
    }
  }

  /** Closes the open tabs of one member, by their row: once they can open the chapter no longer. */
  #closeTabsOf(memberId: string): void {
    for (const socket of this.ctx.getWebSockets(memberId)) {
      if (socket.readyState === WebSocket.OPEN) socket.send(liveEvents.membershipEnded);
      socket.close(1000, membershipEndedReason);
    }
  }
}
