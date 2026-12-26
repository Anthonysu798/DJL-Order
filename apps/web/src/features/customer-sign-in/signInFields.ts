// What the three steps check and show before anything is sent: the email, the six digits, the two names and the label
// the restaurant reads. Pure functions; the API decides again (strict schemas in packages/contracts/auth).

/** `OtpStartRequest.email` takes 254 characters at most. */
export const EMAIL_MAX = 254;
/** `SignUpProfile.first_name` / `last_name`: 1 to 60 characters after trimming. */
export const NAME_MAX = 60;
export const CODE_LENGTH = 6;
/** Seconds before "Send a new code" can be pressed again. */
export const RESEND_WAIT_S = 30;
/** The API allows five tries per code (policy `otpMaxAttempts`); after that it answers "expired". */
export const CODE_TRIES = 5;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** An address never holds a space: typing or pasting one drops it. */
export const cleanEmail = (typed: string): string => typed.replace(/\s/g, "").slice(0, EMAIL_MAX);

export type EmailProblem = "empty" | "format";
export function emailProblem(value: string): EmailProblem | null {
  const v = value.trim();
  if (!v) return "empty";
  return EMAIL.test(v) && v.length <= EMAIL_MAX ? null : "format";
}

/** The digits of what was typed or pasted: a pasted "Your code is 482 913" still fills the boxes. */
export const codeDigits = (text: string): string => text.replace(/\D/g, "").slice(0, CODE_LENGTH);

export const cleanName = (typed: string): string => typed.replace(/\s+/g, " ").trimStart().slice(0, NAME_MAX);
export const nameMissing = (value: string): boolean => value.trim().length === 0;

const firstLetter = (value: string): string => Array.from(value.trim())[0]?.toLocaleUpperCase() ?? "";

/** What a restaurant reads on an order: the first name and the first letter of the last name ("Jordan L."). */
export function orderLabel(first: string, last: string): string {
  const name = first.trim();
  const letter = firstLetter(last);
  if (!name) return "";
  return letter ? `${name} ${letter}.` : name;
}

/** The two letters in the round mark beside the label. */
export const initialsOf = (first: string, last: string): string => `${firstLetter(first)}${firstLetter(last)}`;

/** "0:29": the wait before another code, as a clock. */
export function waitClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Tries left on this code, said only when few remain (after the third wrong one), as the design does. */
export function triesLeft(wrong: number): number | null {
  return wrong >= 3 && wrong < CODE_TRIES ? CODE_TRIES - wrong : null;
}
