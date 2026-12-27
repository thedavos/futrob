/**
 * A `billing_orders` row that is still being paid or will renew: not closed, and not an active
 * one whose cancellation is scheduled. Account deletion waits for it (ADR-0030).
 */
export const OPEN_RENEWAL_SQL = `phase <> 'closed' AND NOT (phase = 'active' AND ending)`;
