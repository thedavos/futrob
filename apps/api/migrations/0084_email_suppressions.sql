-- Email suppression list and idempotent webhook ledger for Resend (ADR-0031).
-- Permanently bounced and complained addresses are skipped by non-critical outbox
-- deliveries without calling the provider or retrying.

ALTER TABLE email_outbox
  DROP CONSTRAINT IF EXISTS email_outbox_skip_reason_check;

ALTER TABLE email_outbox
  ADD CONSTRAINT email_outbox_skip_reason_check
  CHECK (skip_reason IN ('plan_without_email', 'opted_out', 'no_address', 'suppressed'));

CREATE TABLE IF NOT EXISTS email_webhook_events (
  event_id TEXT PRIMARY KEY CHECK (event_id <> ''),
  provider TEXT NOT NULL CHECK (provider <> ''),
  event_type TEXT NOT NULL CHECK (event_type <> ''),
  received_at TIMESTAMPTZ NOT NULL
);

COMMENT ON TABLE email_webhook_events IS
  'Deduplication ledger of verified email provider webhooks (e.g. Svix svix-id).';

CREATE TABLE IF NOT EXISTS email_suppressions (
  email TEXT PRIMARY KEY CHECK (email = lower(email) AND email <> ''),
  reason TEXT NOT NULL CHECK (reason IN ('bounced', 'complained')),
  source_event_id TEXT NOT NULL REFERENCES email_webhook_events (event_id) ON DELETE RESTRICT,
  provider_message_id TEXT,
  suppressed_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

COMMENT ON TABLE email_suppressions IS
  'Normalized email addresses suppressed after a permanent bounce or spam complaint (ADR-0031).';
