/** Roll the populated chapter fixture back across onboarding migrations before replaying older migrations. */
export function removeOnboarding(sql: SqlStorage) {
  sql.exec('DROP TABLE onboarding_progress');
  sql.exec('DROP INDEX onboarding_xp_once');
  for (const column of ['enabled', 'playbook_id', 'kind'])
    sql.exec('ALTER TABLE onboarding_steps DROP COLUMN ' + column);
}
