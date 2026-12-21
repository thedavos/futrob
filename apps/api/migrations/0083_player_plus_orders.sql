-- Each order belongs to exactly one organization or personal account.
ALTER TABLE billing_orders
  ALTER COLUMN organization_id DROP NOT NULL,
  ADD COLUMN actor_id text REFERENCES actors(id) ON DELETE RESTRICT,
  DROP CONSTRAINT billing_orders_plan_key_check,
  ADD CONSTRAINT billing_orders_subject_plan CHECK (
    (organization_id IS NOT NULL AND actor_id IS NULL AND plan_key IN ('pro', 'league'))
    OR (actor_id IS NOT NULL AND organization_id IS NULL AND plan_key = 'player_premium')
  );
CREATE UNIQUE INDEX billing_one_open_player_order ON billing_orders(actor_id)
  WHERE actor_id IS NOT NULL AND phase <> 'closed';
