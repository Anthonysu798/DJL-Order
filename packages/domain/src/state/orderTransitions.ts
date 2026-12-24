// Order lifecycle (specs/01 §4.1). Pure: callers pass the actor, fulfillment and clock reading.
import { DomainError } from "../errors.ts";

export type OrderStatus =
  | "PLACED" | "ACCEPTED" | "PREPARING" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED"
  | "DELIVERY_FAILED" | "COMPLETED" | "REJECTED" | "EXPIRED" | "CANCELED";
export type Actor = "CUSTOMER" | "MERCHANT" | "POS" | "COURIER" | "SYSTEM" | "SUPPORT";
export type SideEffect = "CAPTURE_PAYMENT" | "VOID_PAYMENT" | "NOTIFY_CUSTOMER" | "OPEN_EXCEPTION" | "REFUND_DECISION_REQUIRED";

interface Rule {
  readonly from: readonly OrderStatus[];
  readonly to: OrderStatus;
  readonly actors: readonly Actor[];
  readonly only?: "PICKUP" | "DELIVERY";
  readonly effects: readonly SideEffect[];
  readonly needsReason?: boolean;
}

const RULES: readonly Rule[] = [
  { from: ["PLACED"], to: "ACCEPTED", actors: ["MERCHANT", "POS", "SYSTEM"], effects: ["CAPTURE_PAYMENT", "NOTIFY_CUSTOMER"] },
  { from: ["PLACED"], to: "REJECTED", actors: ["MERCHANT", "POS"], effects: ["VOID_PAYMENT", "NOTIFY_CUSTOMER"], needsReason: true },
  { from: ["PLACED"], to: "EXPIRED", actors: ["SYSTEM"], effects: ["VOID_PAYMENT", "NOTIFY_CUSTOMER"] },
  { from: ["PLACED"], to: "CANCELED", actors: ["CUSTOMER", "SYSTEM"], effects: ["VOID_PAYMENT", "NOTIFY_CUSTOMER"] }, // SYSTEM: food-safety stop (EC-243)
  { from: ["ACCEPTED"], to: "PREPARING", actors: ["MERCHANT", "POS"], effects: [] },
  { from: ["ACCEPTED", "PREPARING"], to: "READY", actors: ["MERCHANT", "POS"], effects: ["NOTIFY_CUSTOMER"] },
  { from: ["READY"], to: "COMPLETED", actors: ["MERCHANT", "SYSTEM"], only: "PICKUP", effects: [] },
  { from: ["ACCEPTED", "PREPARING", "READY"], to: "OUT_FOR_DELIVERY", actors: ["COURIER", "MERCHANT"], only: "DELIVERY", effects: ["NOTIFY_CUSTOMER"] }, // EC-126
  { from: ["OUT_FOR_DELIVERY"], to: "DELIVERED", actors: ["COURIER", "MERCHANT"], only: "DELIVERY", effects: ["NOTIFY_CUSTOMER"] },
  { from: ["OUT_FOR_DELIVERY"], to: "DELIVERY_FAILED", actors: ["COURIER"], only: "DELIVERY", effects: ["OPEN_EXCEPTION", "NOTIFY_CUSTOMER"] },
  { from: ["DELIVERED"], to: "COMPLETED", actors: ["SYSTEM"], only: "DELIVERY", effects: [] },
  { from: ["ACCEPTED", "PREPARING", "READY"], to: "CANCELED", actors: ["SUPPORT"], effects: ["REFUND_DECISION_REQUIRED", "NOTIFY_CUSTOMER"], needsReason: true },
  { from: ["DELIVERY_FAILED"], to: "COMPLETED", actors: ["SUPPORT"], effects: [], needsReason: true },
  { from: ["DELIVERY_FAILED"], to: "CANCELED", actors: ["SUPPORT"], effects: ["REFUND_DECISION_REQUIRED", "NOTIFY_CUSTOMER"], needsReason: true },
];

export interface TransitionRequest {
  readonly from: OrderStatus;
  readonly to: OrderStatus;
  readonly actor: Actor;
  readonly fulfillment: "PICKUP" | "DELIVERY";
  readonly now: Date;
  readonly acceptDeadlineAt: Date;
  readonly paymentAuthorized: boolean;
  readonly reason?: string;
}

export interface TransitionResult {
  readonly status: OrderStatus;
  readonly effects: readonly SideEffect[];
}

function refuse(req: TransitionRequest, why: string): never {
  throw new DomainError("INVALID_TRANSITION", `${req.from} → ${req.to} by ${req.actor}: ${why}`, { from: req.from, to: req.to });
}

export function transitionOrder(req: TransitionRequest): TransitionResult {
  const rule = RULES.find((r) => r.to === req.to && r.from.includes(req.from) && r.actors.includes(req.actor));
  if (!rule) refuse(req, "not allowed");
  if (rule.only && rule.only !== req.fulfillment) refuse(req, `${rule.only.toLowerCase()} orders only`);
  if (rule.needsReason && !req.reason?.trim()) refuse(req, "a reason is required");
  if (req.to === "ACCEPTED") {
    if (!req.paymentAuthorized) refuse(req, "payment is not authorized");
    if (req.now >= req.acceptDeadlineAt) refuse(req, "accept deadline has passed"); // late accept after EXPIRED
  }
  if (req.to === "EXPIRED" && req.now < req.acceptDeadlineAt) refuse(req, "accept deadline not reached");
  return { status: req.to, effects: rule.effects };
}

export const TERMINAL_STATUSES: readonly OrderStatus[] = ["COMPLETED", "REJECTED", "EXPIRED", "CANCELED"];
