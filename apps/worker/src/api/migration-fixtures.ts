export function removeEvents(sql: SqlStorage) {
  for (const table of ['event_tasks', 'event_roles', 'event_budget_lines'])
    sql.exec('DROP TABLE ' + table);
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
