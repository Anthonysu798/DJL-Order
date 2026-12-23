// Numbers that get a restaurant's urgent texts (08 §6, MRC-003, MRC-009): at most three, shown by their last four digits.
import { z } from "zod";
import { IsoInstant, Uuid } from "../auth/index.ts";

/** Stable id of one number, not reversible to it. */
export const AlertPhoneId = z.string().regex(/^[0-9a-f]{16}$/);
export const AlertPhones = z.strictObject({ phones: z.array(z.strictObject({ id: AlertPhoneId, last4: z.string().regex(/^\d{4}$/) })).max(3) });
export type AlertPhones = z.infer<typeof AlertPhones>;
/** North American numbers only: a texted number elsewhere is a typo or a cost attack. */
export const AddAlertPhoneBody = z.strictObject({ phone_e164: z.string().regex(/^\+1[2-9]\d{2}[2-9]\d{6}$/) });
export type AddAlertPhoneBody = z.infer<typeof AddAlertPhoneBody>;
/** The number is added once the person holding the phone read this code out. */
export const AlertPhoneCodeSent = z.strictObject({ challenge_id: Uuid, expires_at: IsoInstant });
export type AlertPhoneCodeSent = z.infer<typeof AlertPhoneCodeSent>;
export const ConfirmAlertPhoneBody = AddAlertPhoneBody.extend({ challenge_id: Uuid, code: z.string().regex(/^\d{6}$/) });
export type ConfirmAlertPhoneBody = z.infer<typeof ConfirmAlertPhoneBody>;
