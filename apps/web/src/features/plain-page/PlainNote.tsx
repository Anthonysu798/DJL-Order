// Something to read before the rest of a plain page: that a text is a draft, or an older version. The customer site's
// look (styles/plain.css); announced like the notice it replaces.
import { Alert02Icon, Icon, InformationCircleIcon } from "@maple/ui";
import type { ReactNode } from "react";
import "./styles/plain.css";

export function PlainNote({ tone = "info", children }: { readonly tone?: "info" | "warning"; readonly children: ReactNode }) {
  return (
    <div role="status" className={tone === "warning" ? "pp-nt warn" : "pp-nt"}>
      <Icon icon={tone === "warning" ? Alert02Icon : InformationCircleIcon} className="i" />
      <div>{children}</div>
    </div>
  );
}
