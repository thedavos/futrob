-- New checkouts only. Never infer a buyer or consent for historical payments.
CREATE TABLE billing_purchase_consents (
 order_id text PRIMARY KEY REFERENCES billing_orders(id),
 actor_id text NOT NULL REFERENCES actors(id),
 verified_email text NOT NULL, client_ip inet, user_agent text,
 locale text NOT NULL CHECK(locale IN ('es','en')),
 version text NOT NULL, disclosure text NOT NULL,
 plan_key text NOT NULL, price_id text NOT NULL, amount integer NOT NULL CHECK(amount>0),
 currency text NOT NULL, accepted_at timestamptz NOT NULL
);
CREATE TABLE billing_payment_evidence (
 order_id text NOT NULL REFERENCES billing_orders(id),
 reference text NOT NULL, provider text NOT NULL,
 plan_key text NOT NULL, price_id text NOT NULL, paid_until timestamptz NOT NULL,
 payment_intent text, charge_id text, authentication text,
 PRIMARY KEY(order_id,reference),
 FOREIGN KEY(order_id,reference) REFERENCES billing_receipts(order_id,reference)
);
CREATE INDEX billing_evidence_intent ON billing_payment_evidence(payment_intent) WHERE payment_intent IS NOT NULL;
CREATE INDEX billing_evidence_charge ON billing_payment_evidence(charge_id) WHERE charge_id IS NOT NULL;
CREATE TABLE billing_service_usage_evidence (
 order_id text NOT NULL REFERENCES billing_orders(id), reference text NOT NULL,
 kind text NOT NULL, fact_id text NOT NULL, happened_at timestamptz NOT NULL,
 PRIMARY KEY(order_id, reference, kind, fact_id),
 FOREIGN KEY(order_id,reference) REFERENCES billing_receipts(order_id,reference)
);
-- Record consumed units only after successful commit. Released reservations are excluded at report time.
CREATE FUNCTION billing_record_consumption() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO billing_service_usage_evidence(order_id,reference,kind,fact_id,happened_at)
 SELECT o.id,r.reference,NEW.quota_key,NEW.usage_key,NEW.consumed_at
 FROM billing_orders o JOIN billing_receipts r ON r.order_id=o.id
 JOIN billing_payment_evidence e USING(order_id,reference)
 WHERE o.organization_id=NEW.organization_id AND o.phase IN ('active','past_due')
 AND NEW.consumed_at>=r.paid_at AND NEW.consumed_at<e.paid_until
 ORDER BY r.paid_at DESC LIMIT 1 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER billing_capture_usage AFTER INSERT ON billing_quota_consumptions
 FOR EACH ROW EXECUTE FUNCTION billing_record_consumption();

CREATE TABLE billing_communications (
 id text PRIMARY KEY, order_id text NOT NULL REFERENCES billing_orders(id),
 kind text NOT NULL, subject text NOT NULL, body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), scheduled_at timestamptz NOT NULL DEFAULT now(),
 next_attempt timestamptz DEFAULT now(), attempts integer NOT NULL DEFAULT 0,
 accepted_at timestamptz, provider_message_id text, obsolete boolean NOT NULL DEFAULT false
);
CREATE TABLE billing_delivery_observations (
 communication_id text NOT NULL REFERENCES billing_communications(id),
 observed_at timestamptz NOT NULL DEFAULT now(), event text NOT NULL,
 PRIMARY KEY(communication_id,observed_at)
);
CREATE FUNCTION billing_protect_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND current_setting('futrob.billing_purge',true)='on' THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND OLD.accepted_at IS NULL AND
 (OLD.id,OLD.order_id,OLD.kind,OLD.subject,OLD.body,OLD.created_at,OLD.scheduled_at) IS NOT DISTINCT FROM
 (NEW.id,NEW.order_id,NEW.kind,NEW.subject,NEW.body,NEW.created_at,NEW.scheduled_at) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'billing message is immutable';
END $$;
CREATE TRIGGER protect_message BEFORE UPDATE OR DELETE ON billing_communications
 FOR EACH ROW EXECUTE FUNCTION billing_protect_message();
CREATE INDEX billing_mail_due ON billing_communications(next_attempt) WHERE NOT obsolete AND accepted_at IS NULL;

-- Append one observation per signed provider event or explicit admin entry.
-- Keep events that arrive before the receipt. Resolve the reference at read time.
CREATE TABLE billing_disputes (
 event_id text NOT NULL, provider text NOT NULL CHECK(provider IN ('stripe','paddle','culqi')),
 external_id text NOT NULL, created_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 reference text, payment_intent text, charge_id text, amount bigint NOT NULL CHECK(amount>=0),
 currency text NOT NULL, reason text NOT NULL, deadline timestamptz,
 status text NOT NULL CHECK(status IN ('open','review','won','lost','closed')),
 actor_id text REFERENCES actors(id), PRIMARY KEY(provider,event_id)
);
CREATE INDEX billing_case_history ON billing_disputes(provider,external_id,created_at DESC);
CREATE TABLE billing_refunds (
 event_id text NOT NULL, provider text NOT NULL, external_id text NOT NULL,
 reference text, payment_intent text, charge_id text, amount bigint NOT NULL CHECK(amount>=0),
 currency text NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL,
 actor_id text REFERENCES actors(id), PRIMARY KEY(provider,event_id)
);
CREATE TABLE billing_dispute_evidence (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, order_id text REFERENCES billing_orders(id),
 provider text NOT NULL, external_id text, actor_id text REFERENCES actors(id),
 kind text NOT NULL, detail text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_evidence_case ON billing_dispute_evidence(provider,external_id);
CREATE INDEX billing_evidence_order ON billing_dispute_evidence(order_id);
CREATE UNIQUE INDEX billing_one_submission ON billing_dispute_evidence(provider,external_id,kind) WHERE kind='submitted';
CREATE FUNCTION billing_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND current_setting('futrob.billing_purge',true)='on' THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'billing evidence is append only';
END $$;
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['billing_receipts','billing_delivery_observations','billing_purchase_consents','billing_payment_evidence',
 'billing_service_usage_evidence','billing_disputes','billing_refunds','billing_dispute_evidence'] LOOP
 EXECUTE format('CREATE TRIGGER protect_history BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION billing_append_only()',tbl);
 END LOOP;
END $$;

-- Only exact, unambiguous provider matches may expose a tenant's evidence.
CREATE VIEW billing_current_disputes AS
WITH latest AS (
 SELECT DISTINCT ON (provider,external_id) * FROM billing_disputes
 ORDER BY provider,external_id,created_at DESC,
 (status IN ('won','lost','closed')) DESC, (status='review') DESC, recorded_at DESC, event_id DESC
)
SELECT d.*, link.order_id, link.receipt, link.paid_until, link.authentication,
 EXISTS(SELECT 1 FROM billing_dispute_evidence x WHERE x.provider=d.provider AND x.external_id=d.external_id AND x.kind='submitted') AS submitted
FROM latest d
LEFT JOIN LATERAL (
 SELECT min(e.order_id) AS order_id,min(e.reference) AS receipt,min(e.paid_until) AS paid_until,min(e.authentication) AS authentication
 FROM billing_payment_evidence e JOIN billing_receipts r USING(order_id,reference)
 WHERE e.provider=d.provider AND r.currency=d.currency AND r.amount>=d.amount AND
 (d.charge_id IS NULL OR e.charge_id IS NULL OR e.charge_id=d.charge_id) AND
 (d.payment_intent IS NULL OR e.payment_intent IS NULL OR e.payment_intent=d.payment_intent) AND
 (e.reference=d.reference OR e.payment_intent=d.payment_intent OR e.charge_id=d.charge_id)
 HAVING count(*)=1
) link ON true;
