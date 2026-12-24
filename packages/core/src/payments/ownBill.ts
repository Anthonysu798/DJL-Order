// Which deliveries the courier company bills the restaurant for (M11 §4.6), and what they cost above what the customer paid.
// One rule for the board, the staff page and the statement: a courier was really booked, on the restaurant's own account.
/** SQL over `deliveries d`. */
export const ON_OWN_BILL = "d.billed_to = 'RESTAURANT' AND d.provider <> 'MERCHANT' AND d.provider_delivery_id IS NOT NULL";

/** One row per order, or none: the company of the last booking and the extra of all of them. */
export const ownBillOf = (orderId: string): string =>
  `SELECT (array_agg(d.provider ORDER BY d.attempt DESC))[1] AS company, sum(d.restaurant_extra_cents)::text AS extra FROM deliveries d WHERE d.order_id = ${orderId} AND ${ON_OWN_BILL} HAVING count(*) > 0`;
