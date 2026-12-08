-- Cuts the D1 rows read/written by the per-minute cron and the dashboard's
-- live-publishing poll. See CLOUDFLARE_PLAN.md, 2026-12-08.

-- 1. The per-minute reconciliation used to INSERT a new worker_job_runs row
--    and then UPDATE it: three rows written a minute (row + index + update),
--    and an ever-growing table that every "latest run" lookup (alerts every
--    15 minutes, Admin overview) sorted in full because the index was on
--    started_at but the lookups order by id. It now keeps one row, updated in
--    place (src/index.ts), so the history goes. The old index is dropped first
--    so this one-time delete does not also pay for index writes.
DROP INDEX IF EXISTS idx_worker_job_runs_job_started;
DELETE FROM worker_job_runs
 WHERE job_name = 'reconciliation'
   AND id < (SELECT max(id) FROM worker_job_runs WHERE job_name = 'reconciliation');
-- Serves "latest run of job X" (ORDER BY id DESC LIMIT 1) straight from the
-- index, and never changes when a row is updated in place.
CREATE INDEX idx_worker_job_runs_job ON worker_job_runs (job_name);

-- 2. The dashboard polls GET /api/v1/posts?status=scheduled,posting every
--    15-60 s while open, and the onboarding check asks for a non-draft post;
--    both scanned the whole posts table.
CREATE INDEX idx_posts_user_status ON posts (user_id, status, scheduled_for);

-- 3. Alerts (every 15 minutes) count recent failures, and the maintenance pass
--    resumes budget holds; both scanned the whole posts table.
CREATE INDEX idx_posts_failed_recent ON posts (updated_at) WHERE status = 'failed';
CREATE INDEX idx_posts_budget_hold ON posts (id) WHERE status = 'budget_hold';
