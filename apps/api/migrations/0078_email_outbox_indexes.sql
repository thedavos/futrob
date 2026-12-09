-- Email outbox indexes (#402), separate from 0077 so DROP INDEX's ACCESS EXCLUSIVE
-- lock on email_outbox is not held while other tables' indexes wait on writers.
-- The replacement builds first under a temporary name (reads and claimDue keep
-- working); the exclusive swap runs last and takes only the commit.

-- Account deletion clears messages by recipient, and ON DELETE CASCADE from actors.
CREATE INDEX IF NOT EXISTS email_outbox_recipient_index
  ON email_outbox (recipient_actor_id);

-- claimDue orders by id COLLATE "C"; the old index needed an extra sort step.
CREATE INDEX IF NOT EXISTS email_outbox_due_c_index
  ON email_outbox (next_attempt_at, id COLLATE "C")
  WHERE status = 'pending';

DROP INDEX IF EXISTS email_outbox_due_index;
ALTER INDEX email_outbox_due_c_index RENAME TO email_outbox_due_index;
