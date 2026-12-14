import type {
  MemberImportFileError,
  MemberImportRowError,
  MemberPreviewStatus,
  PastEventFileError,
  PastEventRowError,
} from '@nucleate/shared/imports';

/** Wording for Story 11.5 (NA-73) chapter imports, loaded lazily with its screens. */
export const importWords = {
  title: 'Import',
  whatFor:
    'Bring in members to invite or past events from a CSV or TSV file. Every file is previewed with problems marked before anything is saved.',
  backToSettings: 'Back to Settings',
  tabsLabel: 'What to import',
  tabs: {
    members: 'Members',
    events: 'Past events',
  },
  notLoaded: 'Import tools could not be loaded.',
  settingsCardTitle: 'Import',
  settingsCardWhatFor: 'Bring in members to invite or past events from a CSV or TSV file.',
  settingsCardLink: 'Open import tools',
  invitationsCardWhatFor: 'Upload a CSV or TSV file to preview and invite up to 50 people at once.',
  invitationsLink: 'Import from file',
  readyBadge: 'Ready',
  problemPrefix: (message: string) => `Problem: ${message}`,
  rowLabel: (rowNumber: number) => `Row ${rowNumber}`,
  moreRows: (count: number) =>
    count === 1
      ? '1 more valid row is not shown above.'
      : `${count} more valid rows are not shown above.`,
  eventAttendance: (attended: number) => `${attended} attended`,
  eventAttendanceWithSignups: (attended: number, signups?: number) =>
    signups !== undefined ? `${attended} attended · ${signups} signed up` : `${attended} attended`,
  eventAttendanceLabel: 'Attendance',
  members: {
    heading: 'Members to invite',
    whatFor:
      'Upload a CSV or TSV file with an email column and an optional role column (member, coordinator or lead). Up to 50 invitations at a time.',
    fileLabel: 'Members file',
    fileHint: 'Accepted columns: Email (required) and Role (optional, defaults to member).',
    checking: 'Checking addresses against this chapter…',
    previewFailed: 'Could not check addresses right now. Try choosing the file again.',
    previewLabel: 'Members preview',
    summary: (ready: number) =>
      ready === 1 ? 'Ready to invite: 1 member.' : `Ready to invite: ${ready} members.`,
    noneReady: 'No valid rows are ready to invite.',
    skipped: (count: number) =>
      count === 1
        ? '1 row has a problem and will be skipped.'
        : `${count} rows have problems and will be skipped.`,
    confirm: 'Confirm invitations',
    sentToast: 'Invitations sent.',
    notSentToast: 'Not sent. Try again.',
    conflictToast: 'List changed. Check rows.',
    doneSummary: (count: number) =>
      count === 1 ? 'Invited 1 member.' : `Invited ${count} members.`,
    viewPending: 'View pending invitations',
    fileErrors: {
      empty: 'This file has no data rows. Add a header row and at least one member.',
      tooLarge: 'This file is larger than 500 KB. Split it into smaller files.',
      tooManyRows: 'This file has more than 200 rows. Split it into smaller batches.',
      tooManyMembers:
        'You can invite at most 50 members at a time. Split this file into batches of 50.',
      missingEmailColumn: 'Could not find an Email column in the header row.',
    } satisfies Record<MemberImportFileError, string>,
    rowError: (error: MemberImportRowError): string => {
      switch (error.code) {
        case 'formulaPrefix':
          return 'Cells cannot start with a formula character (=, +, -, @).';
        case 'missingEmail':
          return 'Missing email address.';
        case 'invalidEmail':
          return 'Invalid email address.';
        case 'invalidRole':
          return `Unknown role “${error.value}”. Use member, coordinator or lead.`;
        case 'duplicateEmail':
          return 'Duplicate email in this file.';
      }
    },
    chapterStatus: (status: Exclude<MemberPreviewStatus, 'ready'>): string => {
      switch (status) {
        case 'member':
          return 'Already a member of this chapter.';
        case 'invited':
          return 'Already invited to this chapter.';
        case 'address':
          return 'Cannot be invited here.';
      }
    },
  },
  events: {
    heading: 'Past events',
    whatFor:
      'Upload a CSV or TSV file with title, date (YYYY-MM-DD) and attendance columns. Optional columns: sign-ups, location and notes. Up to 200 events at a time.',
    fileLabel: 'Past events file',
    fileHint: 'Dates must be today or earlier in your chapter’s time zone.',
    previewLabel: 'Past events preview',
    summary: (ready: number) =>
      ready === 1 ? 'Ready to import: 1 past event.' : `Ready to import: ${ready} past events.`,
    noneReady: 'No valid rows are ready to import.',
    skipped: (count: number) =>
      count === 1
        ? '1 row has a problem and will be skipped.'
        : `${count} rows have problems and will be skipped.`,
    confirm: 'Import past events',
    importedToast: 'Past events imported.',
    notImportedToast: 'Not imported. Try again.',
    futureDateToast: 'Some dates are in the future.',
    doneSummary: (count: number) =>
      count === 1 ? 'Imported 1 past event.' : `Imported ${count} past events.`,
    viewPastEvents: 'View past events',
    fileErrors: {
      empty: 'This file has no data rows. Add a header row and at least one past event.',
      tooLarge: 'This file is larger than 500 KB. Split it into smaller files.',
      tooManyRows: 'This file has more than 200 rows. Split it into smaller batches.',
      missingRequiredColumns: 'Header row must include Title, Date and Attendance columns.',
    } satisfies Record<PastEventFileError, string>,
    missingColumnsList: (columns: ('title' | 'date' | 'attendance')[]) =>
      `Missing required columns: ${columns.join(', ')}.`,
    rowError: (error: PastEventRowError): string => {
      switch (error.code) {
        case 'formulaPrefix':
          return 'Cells cannot start with a formula character (=, +, -, @).';
        case 'missingTitle':
          return 'Missing event title.';
        case 'titleTooLong':
          return `Title is longer than ${error.max} characters.`;
        case 'missingDate':
          return 'Missing date.';
        case 'invalidDate':
          return 'Invalid date. Use YYYY-MM-DD.';
        case 'futureDate':
          return 'Date must be today or earlier.';
        case 'missingAttendance':
          return 'Missing attendance.';
        case 'invalidAttendance':
          return 'Attendance must be a whole number (0 or more).';
        case 'invalidSignups':
          return 'Sign-ups must be a whole number (0 or more).';
        case 'locationTooLong':
          return `Location is longer than ${error.max} characters.`;
        case 'descriptionTooLong':
          return `Notes are longer than ${error.max} characters.`;
      }
    },
  },
} as const;
