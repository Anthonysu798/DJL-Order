// The field at the bottom of the help centre, where the design draws a message box. It is a search over the answers on
// this page and nothing else: what is typed stays in the browser, and nobody (and no assistant) reads it. Under it, the
// real way to reach a person: the support email.
"use client";
import { useT } from "@maple/i18n";
import { Cancel01Icon, Icon, Search01Icon } from "@maple/ui";
import { useRef, type FormEvent } from "react";

/** "Still stuck? Email … with your order code.", with the address as a link. The sentence is the one the page always had. */
export function HelpContactLine({ email }: { readonly email: string }) {
  const t = useT();
  const body = t("shop.help.contactBody", { email });
  const at = body.indexOf(email);
  const link = <a href={`mailto:${email}`}>{email}</a>;
  return (
    <p className="hp-ft">
      {t("shop.help.contactTitle")}{" "}
      {at < 0 ? <>{body} {link}</> : <>{body.slice(0, at)}{link}{body.slice(at + email.length)}</>}
    </p>
  );
}

interface Props {
  readonly query: string;
  readonly onQuery: (next: string) => void;
  /** Enter was pressed: take the reader to the answers. */
  readonly onSubmit: () => void;
  /** Read to screen readers when the answers change. */
  readonly status: string;
  readonly email: string;
}

export function HelpSearch({ query, onQuery, onSubmit, status, email }: Props) {
  const t = useT();
  const field = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent) => { event.preventDefault(); onSubmit(); };
  const clear = () => { onQuery(""); field.current?.focus(); };
  return (
    <div className="hp-cw">
      <div className="hp-cw-in">
        <form className="hp-cmp" role="search" onSubmit={submit}>
          <Icon icon={Search01Icon} className="i" />
          <label className="cx-sr" htmlFor="hp-search">{t("help.search.label")}</label>
          <input ref={field} id="hp-search" className="hp-ta" type="search" value={query} onChange={(e) => onQuery(e.target.value)}
            placeholder={t("help.search.label")} autoComplete="off" enterKeyHint="search" maxLength={80} />
          {query ? <button type="button" className="hp-x" aria-label={t("help.search.clear")} onClick={clear}><Icon icon={Cancel01Icon} className="i s" /></button> : null}
        </form>
        <p className="cx-sr" role="status">{status}</p>
        <HelpContactLine email={email} />
      </div>
    </div>
  );
}
