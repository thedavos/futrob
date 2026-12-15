-- Persist the reservation BEFORE contacting a processor. Never store card tokens or webhook bodies.
CREATE TABLE billing_orders (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('stripe','paddle','culqi')),
  country text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  plan_key text NOT NULL REFERENCES billing_plans(key) CHECK (plan_key IN ('pro','league')),
  price_id text NOT NULL,
  phase text NOT NULL CHECK (phase IN ('creating','pending','active','past_due','closed')),
  checkout_id text, checkout_url text, customer_id text, subscription_id text,
  paid_until timestamptz, ending boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  check_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, checkout_id), UNIQUE(provider, subscription_id)
);
CREATE UNIQUE INDEX billing_one_open_order ON billing_orders(organization_id) WHERE phase <> 'closed';
CREATE INDEX billing_orders_due ON billing_orders(check_at) WHERE phase IN ('pending','active','past_due');
CREATE TABLE billing_payment_events (
  provider text NOT NULL, event_id text NOT NULL, order_id text NOT NULL REFERENCES billing_orders(id),
  received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(provider,event_id)
);
CREATE TABLE billing_receipts (
  order_id text NOT NULL REFERENCES billing_orders(id),
  reference text NOT NULL, amount bigint NOT NULL CHECK (amount >= 0),
  currency text NOT NULL, paid_at timestamptz NOT NULL,
  PRIMARY KEY(order_id,reference)
);
ALTER TABLE billing_plan_changes ALTER COLUMN changed_by_actor_id DROP NOT NULL;
ALTER TABLE billing_subscriptions ADD COLUMN paid_until timestamptz;
