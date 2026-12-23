// Settings → Your sign-in (SEC-014). It belongs to the person, not the store, so every role has it; a shared counter tablet
// has no person and shows nothing.
"use client";
import type { PasskeyList as List } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, Panel, Skeleton } from "@maple/ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { PasskeyList } from "./PasskeyList.tsx";

const PATHS = { list: "/v1/auth/passkeys", options: "/v1/auth/passkeys/options", create: "/v1/auth/passkeys" } as const;
type State = "loading" | "error" | "nobody" | List["passkeys"];

export function PasskeysPanel({ timeZone }: { readonly timeZone: string }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<State>("loading");
  const load = useCallback(() => apiCall<List>("GET", PATHS.list).then((r) => setState(r.passkeys), (e: unknown) => setState(e instanceof ApiFailure && e.status === 401 ? "nobody" : "error")), []);
  useEffect(() => { void load(); }, [load]);
  if (state === "nobody") return null;
  const signInAgain = async () => { await apiCall("POST", "/v1/auth/sign-out").catch(() => undefined); router.replace("/sign-in?next=/m/settings"); };
  return (
    <Panel title={t("passkeys.title")} description={t("passkeys.body")}>
      {state === "loading" ? <Skeleton className="h-14 w-full" /> : state === "error"
        ? <Banner tone="danger" action={<Button size="sm" onClick={() => void load()}>{t("common.actions.retry")}</Button>}>{t("passkeys.loadFailed")}</Banner>
        : <PasskeyList first={state} paths={PATHS} timeZone={timeZone} confirm={() => (
          <div className="flex flex-col items-start gap-4">
            <p className="text-[15px] text-ink-muted">{t("passkeys.again")}</p>
            <Button variant="primary" onClick={() => void signInAgain()}>{t("admin.verify.signIn")}</Button>
          </div>
        )} />}
    </Panel>
  );
}
