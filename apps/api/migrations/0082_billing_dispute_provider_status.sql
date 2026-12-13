-- "open" includes both Stripe inquiries and disputes. Keep the exact status from the signed
-- event for submission eligibility. Never infer it for historical or manual entries.
ALTER TABLE billing_disputes ADD COLUMN provider_status text;
