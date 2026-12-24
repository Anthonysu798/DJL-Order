// What delivery needs to know about a store (05 §3.1): its point, zones, subsidy settings and whether the courier
// provider is switched on. Straight-line distance is only the eligibility pre-filter: a courier's price comes from the
// provider (or the ESTIMATE bands), an own-driver zone has one flat fee and minutes set by the restaurant (05 §5).
import type { CourierProvider } from "@maple/adapters";
import type { PoolClient } from "pg";
import { capabilityEnabled } from "../access/index.ts";
import { PROVIDER_CAPABILITY } from "../couriers/index.ts";

export interface DeliveryFacts {
  readonly storeId: string;
  readonly acceptsDelivery: boolean;
  readonly province: string;
  readonly city: string;
  readonly postalCode: string;
  /** The restaurant's public address: courier companies price by street, not by point. */
  readonly addressLine1: string;
  readonly lat: number;
  readonly lng: number;
  readonly subsidyCents: bigint;
  readonly freeThresholdCents: bigint | null;
  /** Farthest reach of any active courier zone from the store, in metres (radius, or the farthest polygon vertex), so a
   * zone-wide ESTIMATE range covers everywhere a FINAL quote can land (M7 review M-3). Null when there is no courier zone. */
  readonly courierRadiusM: number | null;
  readonly hasCourierZone: boolean;
  /** The restaurant's own-driver zones: flat fee (lowest and highest across zones) and minutes. Null without one. */
  readonly ownDrivers: OwnDriverTerms | null;
  /** Checked insurance for its own drivers that has not run out (EC-245); without it they are not offered. */
  readonly driversInsured: boolean;
  /** Somebody can drive right now: at least one confirmed, active driver. */
  readonly hasDriver: boolean;
}

export interface OwnDriverTerms { readonly feeLowCents: bigint; readonly feeHighCents: bigint; readonly etaMinutes: number }

interface FactsRow {
  id: string; accepts_delivery: boolean; delivery_mode: string; province: string; city: string; postal_code: string; address_line1: string; lat: number; lng: number;
  subsidy: string; threshold: string | null; radius: number | null; has_courier_zone: boolean;
  own_low: string | null; own_high: string | null; own_eta: number | null; has_driver: boolean; insured: boolean;
}

/** An own-driver zone counts only with a fee and minutes: never a delivery at an unknown price. */
const OWN_ZONE = "z.mode = 'MERCHANT_DRIVERS' AND z.merchant_delivery_fee_cents IS NOT NULL AND z.merchant_delivery_eta_minutes IS NOT NULL";
const IN_ZONE = `((z.kind = 'RADIUS' AND ST_DWithin(s.location, p.pt, z.radius_m)) OR (z.kind = 'POLYGON' AND ST_Covers(z.polygon, p.pt)))`;

export async function loadDeliveryFacts(tx: PoolClient, storeId: string, now: Date): Promise<DeliveryFacts> {
  const { rows } = await tx.query<FactsRow>(
    `SELECT s.id, s.accepts_delivery, s.delivery_mode, s.province, s.city, s.postal_code, s.address_line1,
       ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng,
       s.delivery_subsidy_cents::text AS subsidy, s.free_delivery_threshold_cents::text AS threshold,
       (SELECT max(CASE WHEN z.kind = 'RADIUS' THEN z.radius_m::float8
                   ELSE (SELECT max(ST_Distance(s.location, (dp).geom::geography)) FROM ST_DumpPoints(z.polygon::geometry) dp) END)
          FROM delivery_zones z WHERE z.store_id = s.id AND z.active AND z.mode = 'PLATFORM_COURIER_API') AS radius,
       EXISTS (SELECT 1 FROM delivery_zones z WHERE z.store_id = s.id AND z.active AND z.mode = 'PLATFORM_COURIER_API') AS has_courier_zone,
       own.low::text AS own_low, own.high::text AS own_high, own.eta AS own_eta, store_has_driver(s.id) AS has_driver,
       (s.review_only OR store_permit_valid(s.id, 'DRIVER_INSURANCE', $2)) AS insured
     FROM stores s LEFT JOIN LATERAL (
       SELECT min(z.merchant_delivery_fee_cents) AS low, max(z.merchant_delivery_fee_cents) AS high, max(z.merchant_delivery_eta_minutes)::int AS eta
         FROM delivery_zones z WHERE z.store_id = s.id AND z.active AND ${OWN_ZONE}) own ON true
     WHERE s.id = $1`, [storeId, now]);
  const r = rows[0];
  if (!r) throw new Error("store facts missing for a visible cart"); // RLS already showed the cart's store
  const courierMode = r.delivery_mode === "PLATFORM_COURIER_API" || r.delivery_mode === "BOTH";
  const hasCourierZone = courierMode && r.has_courier_zone;
  const ownMode = r.delivery_mode === "MERCHANT_DRIVERS" || r.delivery_mode === "BOTH";
  const ownDrivers = ownMode && r.own_low !== null && r.own_high !== null && r.own_eta !== null
    ? { feeLowCents: BigInt(r.own_low), feeHighCents: BigInt(r.own_high), etaMinutes: r.own_eta } : null;
  return {
    storeId: r.id, acceptsDelivery: r.accepts_delivery, province: r.province, city: r.city, postalCode: r.postal_code, addressLine1: r.address_line1, lat: r.lat, lng: r.lng,
    subsidyCents: BigInt(r.subsidy), freeThresholdCents: r.threshold === null ? null : BigInt(r.threshold),
    courierRadiusM: hasCourierZone ? r.radius : null, hasCourierZone, ownDrivers, driversInsured: r.insured, hasDriver: r.has_driver,
  };
}

export interface ZoneCheck {
  /** Straight-line distance from the store. */
  readonly km: number;
  readonly courier: boolean;
  /** The cheapest own-driver zone around the point, or null. */
  readonly own: { readonly feeCents: bigint; readonly etaMinutes: number } | null;
}

/** Which active zones a point is inside. */
export async function zoneCheck(tx: PoolClient, storeId: string, point: { lat: number; lng: number }): Promise<ZoneCheck> {
  const { rows } = await tx.query<{ km: number; courier: boolean; own_fee: string | null; own_eta: number | null }>(
    `WITH p AS (SELECT ST_SetSRID(ST_MakePoint($3::float8, $2::float8), 4326)::geography AS pt)
     SELECT ST_Distance(s.location, p.pt) / 1000.0 AS km,
       EXISTS (SELECT 1 FROM delivery_zones z WHERE z.store_id = s.id AND z.active AND z.mode = 'PLATFORM_COURIER_API' AND ${IN_ZONE}) AS courier,
       own.fee::text AS own_fee, own.eta AS own_eta
     FROM stores s CROSS JOIN p LEFT JOIN LATERAL (
       SELECT z.merchant_delivery_fee_cents AS fee, z.merchant_delivery_eta_minutes::int AS eta FROM delivery_zones z
        WHERE z.store_id = s.id AND z.active AND ${OWN_ZONE} AND ${IN_ZONE} ORDER BY 1, 2 LIMIT 1) own ON true
     WHERE s.id = $1`, [storeId, point.lat, point.lng]);
  const r = rows[0];
  return {
    km: Number(r?.km ?? Infinity), courier: r?.courier ?? false,
    own: r && r.own_fee !== null && r.own_eta !== null ? { feeCents: BigInt(r.own_fee), etaMinutes: r.own_eta } : null,
  };
}

/** EC-128 / DLV-019: a provider is used only while its capability is ON for the store's scope (fail closed). */
export async function courierEnabled(tx: PoolClient, provider: CourierProvider | null, facts: DeliveryFacts): Promise<boolean> {
  if (!provider) return false;
  return capabilityEnabled(tx, PROVIDER_CAPABILITY[provider], { storeId: facts.storeId, province: facts.province, city: facts.city });
}

/** The restaurant's drivers may be offered: insured, switched on for the store's scope (09 §3.2), a zone with terms, and a driver. */
export async function ownDriversEnabled(tx: PoolClient, facts: DeliveryFacts): Promise<boolean> {
  return facts.driversInsured && await capabilityEnabled(tx, "delivery.merchant_drivers", { storeId: facts.storeId, province: facts.province, city: facts.city });
}
