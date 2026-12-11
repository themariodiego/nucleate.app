import type { PartnerStage } from '@nucleate/shared/partners';
import type { SpreadsheetRowError } from '@nucleate/shared/partners-csv';

/** All wording for the chapter partners pipeline (story 10.4; lazy-loaded with the Partners screens). */
export const partnerWords = {
  title: 'Partners',
  subtitle: 'Track sponsors and partners, their contacts and where each conversation stands.',
  backToPartners: 'Back to partners',
  addButton: 'Add organisation',
  importButton: 'Import spreadsheet',
  listLabel: 'Partners',
  allStages: 'All',
  stages: {
    lead: 'Lead',
    contacted: 'Contacted',
    in_conversation: 'In conversation',
    proposal: 'Proposal',
    committed: 'Committed',
    lost: 'Lost',
  } satisfies Record<PartnerStage, string>,
  stageFor: (name: string) => `Stage for ${name}`,
  unassigned: 'Unassigned',
  ownerLine: (name: string | null) => (name ? `Owner: ${name}` : 'Owner: Unassigned'),
  contactsCount: (count: number) =>
    count === 0 ? 'No contacts yet' : count === 1 ? '1 contact' : `${count} contacts`,
  staleBadge: (count: number) =>
    count === 1 ? '1 contact due for review' : `${count} contacts due for review`,
  empty: 'No partner organisations yet. Add one or import a spreadsheet.',
  emptyStage: 'No organisations in this stage.',
  failed: 'Could not load partners.',
  detailFailed: 'Could not load this organisation.',
  refusedTitle: 'Partners is for the partnerships team',
  refusedSays: 'Only chapter leads and members of the Partnerships team can open Partners.',
  notFoundTitle: 'This organisation was not found',
  notFoundSays: 'It may have been removed, or the address may be wrong.',
  toasts: {
    added: 'Organisation added.',
    stageUpdated: 'Stage updated.',
    ownerUpdated: 'Owner updated.',
    contactAdded: 'Contact added.',
    contactDeleted: 'Contact deleted.',
    imported: 'Partners imported.',
    notSaved: 'Could not save. Try again.',
    duplicate: 'An organisation with this name already exists.',
    noOwner: 'Choose an active owner on the partnerships team.',
  },
  form: {
    title: 'Add organisation',
    whatFor: 'Record who we are approaching, what we are asking for and who owns the conversation.',
    organisation: 'Organisation',
    organisationMissing: 'Enter the organisation name.',
    ask: 'What we are asking for',
    askHint: 'For example, venue sponsorship, a speaker or an annual grant.',
    askMissing: 'Say what we are asking for.',
    owner: 'Owner',
    ownerMissing: 'Choose an owner.',
    stage: 'Stage',
    contactsHeading: 'Business contacts',
    contactsHint: 'Record business details only and where we got them.',
    contactName: 'Contact name',
    contactNameMissing: 'Enter the contact’s name.',
    contactRole: 'Role',
    contactEmail: 'Business email',
    contactEmailWrong: 'Enter a valid email address, such as name@example.org.',
    contactSource: 'Where we got their details',
    contactSourceHint: 'For example, Met at Nordic Biotech Summit.',
    contactSourceMissing: 'Say where we got this contact’s details.',
    lastContactedAt: 'Last contact date',
    lastContactedAtWrong: 'Enter a valid date (YYYY-MM-DD).',
    formulaNotAllowed: 'Cannot start with =, +, -, @, tab or carriage return.',
    checkFields: 'Check the highlighted fields and try again.',
    addAnotherContact: 'Add another contact',
    removeContact: 'Remove',
    submit: 'Save organisation',
    cancel: 'Cancel',
  },
  detail: {
    stageLabel: 'Stage',
    ownerLabel: 'Owner',
    askHeading: 'What we are asking for',
    askEmpty: 'No ask recorded yet.',
    contactsHeading: 'Contacts',
    contactsLabel: 'Contacts',
    addContact: 'Add contact',
    addContactTitle: 'Add contact',
    addContactSubmit: 'Save contact',
    emptyContacts: 'No contacts yet. Add a business contact with where we got their details.',
    sourcePrefix: (source: string) => `Source: ${source}`,
    lastContact: (day: string) => `Last contact: ${day}`,
    staleWarning: 'No activity for 24 months — review for deletion.',
    deleteShort: 'Delete',
    deleteButton: (name: string) => `Delete ${name}`,
    deleteAsk: (name: string) => ({
      title: `Delete ${name}?`,
      means: 'Their details will be removed completely and cannot be recovered.',
      confirm: 'Delete contact',
      cancel: 'Cancel',
    }),
  },
  import: {
    title: 'Import spreadsheet',
    whatFor:
      'Choose a CSV or TSV file to preview organisations and contacts before anything is saved.',
    fileLabel: 'Spreadsheet file',
    fileHint: 'Columns: Organisation, Ask, Stage, Owner, Contact name, Role, Email, Source.',
    defaultSourceLabel: 'Default source for contacts',
    defaultSourceHint: 'Used when a contact row has no Source column value.',
    defaultSourceMissing: 'Say where this spreadsheet came from.',
    defaultSourceFor: (fileName: string, day: string) => `Imported from ${fileName} on ${day}`,
    summary: (orgs: number, contacts: number) =>
      `Ready to import: ${orgs} ${orgs === 1 ? 'organisation' : 'organisations'}, ${contacts} ${contacts === 1 ? 'contact' : 'contacts'}.`,
    skipped: (errors: number) =>
      `${errors} ${errors === 1 ? 'row has' : 'rows have'} errors and will be skipped.`,
    previewLabel: 'Import preview',
    rowLabel: (row: number) => `Row ${row}`,
    moreRows: (count: number) =>
      count === 1
        ? '1 more valid row is ready to import and not shown in this preview.'
        : `${count} more valid rows are ready to import and not shown in this preview.`,
    rowError: (error: SpreadsheetRowError): string => {
      switch (error.code) {
        case 'formulaPrefix':
          return 'Cells cannot start with =, +, -, @, tab or carriage return.';
        case 'missingOrganisation':
          return 'Missing organisation name.';
        case 'organisationTooLong':
          return `Organisation name exceeds ${error.max} characters.`;
        case 'askTooLong':
          return `Ask exceeds ${error.max} characters.`;
        case 'unknownStage':
          return `Unknown stage “${error.value}”.`;
        case 'contactNameTooLong':
          return `Contact name exceeds ${error.max} characters.`;
        case 'contactRoleTooLong':
          return `Contact role exceeds ${error.max} characters.`;
        case 'contactSourceTooLong':
          return `Contact source exceeds ${error.max} characters.`;
        case 'invalidEmail':
          return `Invalid email “${error.value}”.`;
        case 'missingContactName':
          return 'Contact details need a contact name.';
        case 'invalidDate':
          return `Invalid date “${error.value}” (use YYYY-MM-DD).`;
      }
    },
    fileErrors: {
      empty: 'This file has no data rows to import.',
      tooLarge: 'This file is too large. Keep spreadsheets under 500 KB.',
      tooManyRows: 'Too many rows. Import up to 200 rows at a time.',
      missingOrganisationColumn: 'Add an Organisation column to the header row.',
    },
    submit: 'Import organisations',
    cancel: 'Cancel',
  },
} as const;
