// Issue shapes for menu validation at publish (specs/02 §7). Messages are plain developer English and never
// echo merchant text (it is untrusted data, §8); the dashboard maps `code` to i18n copy.
import type { NameTranslations } from "./menu.ts";
import { screenMerchantText, type MerchantTextField } from "./screenMerchantText.ts";

export type MenuErrorCode =
  | "NO_PRICE" | "PRICE_OUT_OF_RANGE" | "NO_TAX_CATEGORY" | "RESTRICTED_ITEM" | "BAD_GROUP_BOUNDS"
  | "DUPLICATE_STABLE_KEY" | "EMPTY_MENU" | "UNSAFE_TEXT" | "NESTING_TOO_DEEP" | "UNKNOWN_REFERENCE";

export type MenuWarningCode = "NO_IMAGE" | "NO_DESCRIPTION" | "ALLERGENS_MOSTLY_UNKNOWN" | "PRICE_JUMP" | "LONG_NAME";

export type MenuIssueCode = MenuErrorCode | MenuWarningCode;

export interface MenuIssue {
  readonly code: MenuIssueCode;
  /** Stable key of the category, item or group the issue is about (absent for menu-wide issues). */
  readonly stableKey?: string;
  readonly field?: string;
  readonly message: string;
}

export interface MenuValidation {
  readonly errors: MenuIssue[];
  readonly warnings: MenuIssue[];
}

/** Collects issues while the checks run; `result()` freezes them into a MenuValidation. */
export class IssueSink {
  readonly errors: MenuIssue[] = [];
  readonly warnings: MenuIssue[] = [];

  error(code: MenuErrorCode, message: string, stableKey?: string, field?: string): void {
    this.errors.push(issue(code, message, stableKey, field));
  }

  warn(code: MenuWarningCode, message: string, stableKey?: string, field?: string): void {
    this.warnings.push(issue(code, message, stableKey, field));
  }

  /**
   * §8: names are hard-blocked on any attack signal (BLOCK); a description that needs admin review (REVIEW)
   * is also an error here, so the version stays DRAFT until review clears it.
   */
  screen(kind: MerchantTextField, text: string, stableKey: string, field: string): void {
    const { status, signals } = screenMerchantText(kind, text);
    if (status === "OK") return;
    const why = status === "BLOCK" ? "blocked by the merchant-text screen" : "held for admin review";
    this.error("UNSAFE_TEXT", `${field} ${why} (${signals.join(", ")}).`, stableKey, field);
  }

  /** Translations reach customers and assistants like the name itself, so they pass the same screen. */
  screenTranslations(kind: MerchantTextField, names: NameTranslations | undefined, stableKey: string, field: string): void {
    for (const [locale, text] of Object.entries(names ?? {})) this.screen(kind, text, stableKey, `${field}[${locale}]`);
  }

  result(): MenuValidation {
    return { errors: [...this.errors], warnings: [...this.warnings] };
  }
}

function issue(code: MenuIssueCode, message: string, stableKey?: string, field?: string): MenuIssue {
  return { code, message, ...(stableKey === undefined ? {} : { stableKey }), ...(field === undefined ? {} : { field }) };
}

/** Reports every key that appears more than once. */
export function checkDuplicates(sink: IssueSink, keys: readonly string[], what: string, scope?: string): void {
  const seen = new Set<string>();
  const reported = new Set<string>();
  for (const key of keys) {
    if (seen.has(key) && !reported.has(key)) {
      reported.add(key);
      sink.error("DUPLICATE_STABLE_KEY", `Duplicate ${what} key in this version.`, scope ?? key, scope ? `options[${key}]` : undefined);
    }
    seen.add(key);
  }
}
