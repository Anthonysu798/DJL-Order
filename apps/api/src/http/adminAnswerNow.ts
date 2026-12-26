// Console writes whose answer names people: staff names and emails, or a customer's masked email. `idempotency_keys` must
// not become a second copy of those (09 §12, 10 PRIV): it outlives an erasure. Only the status is stored for them, and a
// repeat reads the same list as it is now. The change itself is not done again.
import { getAdminGrowth, listAreas, listPrivacyRequests, listStaff, listStaffPasskeys, type AdminActor, type AdminDeps } from "@maple/core";

type Read = (deps: AdminDeps, actor: AdminActor) => Promise<unknown>;
/** Each reader gives what the write routes under its path answer, and asks for no more than the role they need. */
const READ_NOW: readonly (readonly [RegExp, Read])[] = [
  [/^\/v1\/admin\/staff(\/|$)/, async (deps, actor) => ({ staff: await listStaff(deps, actor) })], // names, masked emails
  [/^\/v1\/admin\/passkeys\//, async (deps, actor) => ({ passkeys: await listStaffPasskeys(deps, actor) })], // a device's name is often its owner's
  [/^\/v1\/admin\/areas\//, listAreas], // who changed a place: a staff email, in full
  [/^\/v1\/admin\/growth\//, getAdminGrowth], // customers' masked emails, and notes about them
  [/^\/v1\/admin\/privacy-requests$/, listPrivacyRequests], // the masked email of the person who asked
];

/** The reader for a path, or null when the first answer itself is stored. */
export const answerNow = (path: string): Read | null => READ_NOW.find(([route]) => route.test(path))?.[1] ?? null;
