// Directions to the drop-off. The unit, name, phone and notes stay out of the link (AGENTS §5).
import type { DriverDelivery } from "@maple/contracts";
import { directionsLink } from "../map-link/index.ts";

type Dropoff = NonNullable<DriverDelivery["dropoff"]>;
export const mapLink = (d: Pick<Dropoff, "line1" | "city" | "province" | "postal_code">): string => directionsLink(`${d.line1}, ${d.city}, ${d.province} ${d.postal_code}`);
