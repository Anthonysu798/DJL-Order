// Small pieces the three steps share: a translated sentence with a link or a bold word inside it, the legal links, the
// tick at the end of a field, and how a problem is said.
"use client";
import { useT, type MessageKey, type Translate } from "@maple/i18n";
import { Icon, Tick02Icon } from "@maple/ui";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { Problem } from "./signInApi.ts";

type Slots = Readonly<Record<string, ReactNode>>;

/** A translated sentence whose named gaps ({terms}, {email}) are filled with elements. The catalog holds text only. */
export function lineWith(translate: (marks: Record<string, string>) => string, slots: Slots): ReactNode[] {
  const marks = Object.fromEntries(Object.keys(slots).map((name) => [name, `@@${name}@@`]));
  return translate(marks).split(/@@(\w+)@@/).map((piece, i) => (i % 2 === 1 ? <Fragment key={piece}>{slots[piece]}</Fragment> : piece));
}

/** Terms and privacy open beside the page, so a half-typed code or name is not lost. */
export function LegalLink({ base, page, children }: { readonly base: string; readonly page: "terms" | "privacy"; readonly children: ReactNode }) {
  const t = useT();
  return <a href={`${base}/legal/${page}`} target="_blank" rel="noopener noreferrer">{children}<span className="cx-sr"> ({t("signin.newTab")})</span></a>;
}

/** "By … you agree to the Terms and the Privacy Policy." */
export function AgreeLine({ base, sentence, className, style }: { readonly base: string; readonly sentence: "signin.agree" | "signup.agree"; readonly className: string; readonly style?: CSSProperties }) {
  const t = useT();
  return (
    <p className={className} style={style}>
      {lineWith((marks) => t(sentence, marks), {
        terms: <LegalLink base={base} page="terms">{t("signin.terms")}</LegalLink>,
        privacy: <LegalLink base={base} page="privacy">{t("signin.privacyPolicy")}</LegalLink>,
      })}
    </p>
  );
}

/** Where an element stands in a step's entrance (the kit's .rise waits 70 ms per place). */
export const nth = (i: number) => ({ "--i": i }) as CSSProperties;

/** The green tick inside a field whose value looks right. */
export function FieldTick({ show }: { readonly show: boolean }) {
  const t = useT();
  return show ? <span className="wb-okm" role="img" aria-label={t("signin.looksRight")}><Icon icon={Tick02Icon} className="i s" /></span> : null;
}

/** `generic`: what this step says when the reason is not one it can name. */
export function problemText(t: Translate<MessageKey>, problem: Problem, generic: MessageKey): string {
  switch (problem.kind) {
    case "rateLimited": return problem.minutes === null ? t("signin.errors.rateLimitedLater") : t("signin.errors.rateLimited", { count: problem.minutes });
    case "offline": return t("signin.errors.offline");
    case "email": return t("signin.errors.format");
    case "name": return t("signup.errors.name");
    case "generic": return t(generic);
  }
}
