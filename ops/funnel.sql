-- Sign-up funnel for postfalcon.co, by sign-up week (last 8 weeks).
-- Cloudflare D1 / SQLite; read-only. All stored timestamps are Unix seconds (UTC).
--
-- Run in the Cloudflare dashboard: Workers & Pages -> D1 -> choose the
-- postfalcon-staging or postfalcon-production database -> Console, then paste
-- this query. Do not run with psql or against the PostgreSQL/Docker database.
-- Admins are left out.
--
-- signed_up    new accounts that week
-- connected    of those, connected at least one social account
-- scheduled    of those, ever scheduled or published a post (drafts don't count)
-- published    of those, had at least one post actually go out
-- trial        of those, have a Stripe customer and renewal timestamp
-- paying       of those, paying now (Stripe subscription active / past_due)
-- free_access  of those, given free access by hand (active, no Stripe subscription)
WITH users_in_range AS (
  SELECT
    users.*,
    (users.stripe_customer_id IS NOT NULL AND users.plan_renews_at IS NOT NULL) AS billed
  FROM users
  WHERE users.is_admin = 0
    AND users.created_at >= unixepoch('now', '-56 days')
)
SELECT
  date(users_in_range.created_at, 'unixepoch', '-6 days', 'weekday 1') AS week_of,
  COUNT(*) AS signed_up,
  SUM(CASE WHEN EXISTS (
    SELECT 1 FROM social_accounts
    WHERE social_accounts.user_id = users_in_range.id
  ) THEN 1 ELSE 0 END) AS connected,
  SUM(CASE WHEN EXISTS (
    SELECT 1 FROM posts
    WHERE posts.user_id = users_in_range.id
      AND posts.status IN ('scheduled', 'posting', 'posted', 'failed')
  ) THEN 1 ELSE 0 END) AS scheduled,
  SUM(CASE WHEN EXISTS (
    SELECT 1 FROM posts
    WHERE posts.user_id = users_in_range.id
      AND posts.status = 'posted'
  ) THEN 1 ELSE 0 END) AS published,
  SUM(CASE WHEN users_in_range.billed THEN 1 ELSE 0 END) AS trial,
  SUM(CASE WHEN users_in_range.billed
    AND users_in_range.plan_status IN ('active', 'past_due')
    THEN 1 ELSE 0 END) AS paying,
  SUM(CASE WHEN NOT users_in_range.billed
    AND users_in_range.plan_status = 'active'
    THEN 1 ELSE 0 END) AS free_access
FROM users_in_range
GROUP BY week_of
ORDER BY week_of;
