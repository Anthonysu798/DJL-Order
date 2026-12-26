// What a notice says in the bell (09 §17): a title, a line under it and the order's code. A notice carries kinds and ids;
// the words come from the catalogs, and the store's name is the only text that is not ours.
import type { StaffNotice } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import type { Role } from "./navigation.ts";

type T = (key: MessageKey) => string;
export interface NoticeWords { readonly title: string; readonly about: readonly string[]; readonly code: string | null }

const ROLES: readonly string[] = ["SUPPORT", "OPS", "FINANCE", "ADMIN"] satisfies readonly Role[];
const roleOf = (n: StaffNotice, t: T): string[] => (n.target_key && ROLES.includes(n.target_key) ? [t(`admin.role.${n.target_key as Role}`)] : []);

/** A switch we have a name for is shown by that name; one this build does not know yet by its key. */
function switchOf(n: StaffNotice, t: T): string[] {
  if (!n.target_key) return [];
  const key = `admin.switches.key.${n.target_key.replaceAll(".", "_")}`;
  const name = t(key as MessageKey);
  return [name === key ? n.target_key : name];
}

const kept = (parts: readonly (string | null)[]): string[] => parts.filter((p): p is string => Boolean(p));

export function wordsOf(n: StaffNotice, t: T): NoticeWords {
  const kind = t(`inbox.kind.${n.kind}`);
  switch (n.kind) {
    case "EXCEPTION_OPENED": return { title: n.exception_type ? t(`admin.exceptions.type.${n.exception_type}`) : kind, about: kept([n.store_name]), code: n.short_code };
    case "CASE_OPENED": case "CASE_REPLIED":
      return { title: n.case_category ? t(`tools.support.category.${n.case_category}`) : kind, about: kept([kind, n.store_name]), code: n.short_code };
    case "STORE_SUBMITTED": return { title: n.store_name ?? t("inbox.store"), about: [kind], code: null };
    case "SWITCH_ON": case "SWITCH_OFF": return { title: kind, about: switchOf(n, t), code: null };
    case "FEE_PROPOSED": return { title: kind, about: kept([t("inbox.decide"), n.store_name]), code: null };
    default: return { title: kind, about: roleOf(n, t), code: null };
  }
}
