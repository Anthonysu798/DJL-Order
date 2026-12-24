// The chat app may refuse to open a page (its own rules, or the person said no). Pressing the same button again won't help,
// so the card gives the link to copy. Copying from inside a chat card can be refused too: the link then stays selected.
import { useT } from "@maple/i18n/agent";
import { useEffect, useRef, useState } from "react";
import { Button } from "./Button.tsx";
import { Notice } from "./States.tsx";

async function copy(field: HTMLInputElement): Promise<boolean> {
  field.focus({ preventScroll: true });
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    return true;
  } catch {
    try {
      return document.execCommand("copy"); // still the only way in a frame without clipboard permission
    } catch {
      return false;
    }
  }
}

export function LinkToCopy({ url }: { readonly url: string }) {
  const t = useT();
  const field = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<"copied" | "selected" | null>(null);
  useEffect(() => { setResult(null); }, [url]);
  return (
    <div className="w-group-gap">
      <Notice tone="warning">{t("agent.widget.linkBlocked")}</Notice>
      <input ref={field} className="w-link" readOnly value={url} aria-label={t("agent.widget.linkLabel")} onFocus={(e) => e.currentTarget.select()} />
      <Button variant="primary" block onClick={() => { if (field.current) void copy(field.current).then((ok) => setResult(ok ? "copied" : "selected")); }}>{t("agent.widget.copyLink")}</Button>
      <p className="w-small" role="status">{result ? t(`agent.widget.${result === "copied" ? "linkCopied" : "linkSelected"}`) : ""}</p>
    </div>
  );
}
