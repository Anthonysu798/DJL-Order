// A stable id for one phone number that says nothing about the number (review L6): used where a list's order can change.
import { createHmac } from "node:crypto";

export const phoneKey = (pepper: Uint8Array, e164: string): string => createHmac("sha256", pepper).update(`sms:${e164}`).digest("hex").slice(0, 16);
