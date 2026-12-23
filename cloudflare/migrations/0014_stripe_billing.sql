-- Stripe billing (src/lib/billing.ts). The other billing columns and the
-- billing_events table have been in the schema since 0002.
--
-- plan_card_on_file: is there a card to charge when a trial ends? Trials start
-- without one. NULL = not known / not on a trial; 0 shows the "add a card" banner.
ALTER TABLE users ADD COLUMN plan_card_on_file INTEGER CHECK (plan_card_on_file IN (0, 1));
-- billing_checked_at: when the subscription was last compared with Stripe. The
-- reconciliation works through the longest-unchecked customers a few at a time.
ALTER TABLE users ADD COLUMN billing_checked_at INTEGER;
CREATE INDEX idx_users_billing_check ON users (billing_checked_at) WHERE stripe_customer_id IS NOT NULL;
