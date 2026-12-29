// Stars for a finished order (07 §15): the food, and the delivery when there was one. No words.
import { z } from "zod";

const Stars = z.number().int().min(1).max(5);
/** Below this many a single angry or friendly person would be the average, so it is not shown to anybody. */
export const RATINGS_TO_SHOW = 5;
export const RateOrderBody = z.strictObject({ food: Stars, delivery: Stars.optional() });
export type RateOrderBody = z.infer<typeof RateOrderBody>;
/** `delivery` is absent for a pickup; null: not rated yet. */
export const OrderRating = z.strictObject({ food: Stars.nullable(), delivery: Stars.nullable().optional() });
export type OrderRating = z.infer<typeof OrderRating>;
export const OrderRatingView = z.strictObject({ rating: OrderRating.nullable() });
export type OrderRatingView = z.infer<typeof OrderRatingView>;
