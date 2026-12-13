export function removeWrap(sql: SqlStorage) {
  sql.exec('DROP TABLE release_note_sends');
  sql.exec('DROP TABLE release_note_opt_ins');
  sql.exec('ALTER TABLE task_events DROP COLUMN via_claude');
  sql.exec('ALTER TABLE submissions DROP COLUMN via_claude');
  sql.exec('ALTER TABLE comments DROP COLUMN via_claude');
  sql.exec('DROP TABLE import_requests');
  sql.exec('ALTER TABLE events DROP COLUMN imported_attendance');
  sql.exec('ALTER TABLE events DROP COLUMN imported_signups');
  sql.exec('DROP TABLE file_links');
  sql.exec('ALTER TABLE tasks DROP COLUMN from_one_on_one');
  sql.exec('DROP TABLE slack_posts');
  sql.exec('DROP TABLE slack_config');
  sql.exec('DROP TABLE feedback_notifications');
  sql.exec('DROP TABLE partner_requests');
  sql.exec('DROP TABLE partner_reminders');
  sql.exec('DROP TABLE partner_contact_logs');
  sql.exec('DROP TABLE partner_contacts');
  sql.exec('DROP TABLE partners');
  sql.exec('DROP TABLE feedback');
  sql.exec('DROP TABLE opportunity_saves');
  sql.exec('DROP TABLE opportunities');
  sql.exec('DROP TABLE one_on_one_action_items');
  sql.exec('DROP TABLE one_on_ones');
  sql.exec('DROP TABLE goal_tasks');
  sql.exec('DROP TABLE goals');
  sql.exec('DROP TABLE record_shares');
  sql.exec('DROP TABLE record_entries');
  sql.exec('DROP TABLE member_role_history');
  sql.exec('DROP TABLE perk_requests');
  sql.exec('DROP TABLE perks');
  sql.exec('DROP TABLE seasons');
  sql.exec('DROP TABLE rank_choices');
  sql.exec('DROP INDEX xp_ledger_by_member');
  sql.exec('ALTER TABLE xp_ledger DROP COLUMN by_id');
  sql.exec('DROP TABLE weekly_goals');
  sql.exec('DROP TABLE focus_sessions');
  sql.exec('ALTER TABLE members DROP COLUMN show_working');
  sql.exec('ALTER TABLE members DROP COLUMN redemption_ref');
  sql.exec('DROP TABLE event_wraps');
  sql.exec('DROP INDEX event_crew_xp_once');
  sql.exec('ALTER TABLE xp_ledger DROP COLUMN event_id');
  sql.exec('DROP TABLE event_attendance');
}

export function removeCrew(sql: SqlStorage) {
  removeWrap(sql);
  for (const table of ['event_tasks', 'event_roles', 'event_budget_lines'])
    sql.exec('DROP TABLE ' + table);
}

/** Restore exactly the populated schema immediately before 0032. */
export function removeProposalDecisions(sql: SqlStorage) {
  removeCrew(sql);
  for (const [table, columns] of Object.entries({
    events: ['creation_title', 'approved_budget_minor', 'budget_currency', 'version'],
    proposals: ['first_lead_id', 'last_decision', 'version'],
    settings: ['budget_limit_minor'],
  }))
    for (const column of columns) sql.exec('ALTER TABLE ' + table + ' DROP COLUMN ' + column);
}

export function removeEvents(sql: SqlStorage) {
  removeProposalDecisions(sql);
  sql.exec('DROP TABLE event_reminders');
  sql.exec('DROP TABLE proposal_comments');
  sql.exec('DROP TABLE proposals');
  sql.exec('ALTER TABLE settings DROP COLUMN currency');
  sql.exec('DROP TABLE signups');
  sql.exec('DROP TABLE events');
}

/** Roll the populated chapter fixture back across onboarding migrations before replaying older migrations. */
export function removeOnboarding(sql: SqlStorage) {
  removeEvents(sql);
  sql.exec('DROP TABLE onboarding_progress');
  sql.exec('DROP INDEX onboarding_xp_once');
  for (const column of ['enabled', 'playbook_id', 'kind'])
    sql.exec('ALTER TABLE onboarding_steps DROP COLUMN ' + column);
}
