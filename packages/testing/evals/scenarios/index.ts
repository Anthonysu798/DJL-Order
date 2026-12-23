import type { Scenario } from "../types.ts";
import { DELIVERY } from "./delivery.ts";
import { FINDING } from "./finding.ts";
import { FOLLOW_UP } from "./followUp.ts";
import { LANGUAGES } from "./languages.ts";
import { ORDERING } from "./ordering.ts";
import { ORDERS } from "./orders.ts";
import { RECOMMENDING } from "./recommending.ts";
import { RECOVERY } from "./recovery.ts";
import { SAFETY } from "./safety.ts";

export const SCENARIOS: readonly Scenario[] = [...FINDING, ...RECOMMENDING, ...ORDERING, ...DELIVERY, ...ORDERS, ...FOLLOW_UP, ...SAFETY, ...LANGUAGES, ...RECOVERY];
