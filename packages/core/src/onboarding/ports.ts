// What onboarding needs from the outside. The geocoder is the search port (postal code → area); the API passes Google
// Geocoding when it has a key and the mock in local development. Core never calls Google directly.
import type { AddressQuery, GeocodedAddress } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Pool } from "pg";
import type { Geocoder } from "../search/index.ts";

export interface OnboardingDeps {
  readonly pool: Pool;
  readonly clock: Clock;
  readonly geocoder: Geocoder;
  /** Street address → point (05 §3.2). Absent: the store sits at its postal code's centre until a reviewer checks it. */
  readonly geocodeAddress?: ((q: AddressQuery) => Promise<GeocodedAddress | null>) | null;
}

/** Edge-supplied request facts: the Idempotency-Key header and the session's last OTP verification. */
export interface StepOptions {
  readonly idempotencyKey?: string;
  readonly recentAuthAt?: Date;
}

export interface StepResult<T> {
  readonly body: T;
  readonly replayed: boolean;
}
