// "A new version is ready": the commit the API runs is read again now and then; when it is no longer the one this page
// loaded with, a line at the top offers to reload. Nothing reloads by itself: someone may be in the middle of typing.
"use client";
import type { BuildInfo } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button } from "@maple/ui";
import { useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import { BACKGROUND } from "./useWaiting.ts";

const EVERY_MS = 5 * 60_000;

export function BuildNotice({ build }: { readonly build: string | null }) {
  const t = useT();
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    if (!build) return;
    let open = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      apiCall<BuildInfo>("GET", "/v1/admin/build", undefined, BACKGROUND).then((b) => { if (open && b.version !== build) setNewer(true); }, () => undefined);
    };
    const id = setInterval(read, EVERY_MS);
    document.addEventListener("visibilitychange", read);
    return () => { open = false; clearInterval(id); document.removeEventListener("visibilitychange", read); };
  }, [build]);
  if (!newer) return null;
  return (
    <div className="px-4 pt-3 sm:px-6">
      <Banner tone="info" action={<Button variant="primary" size="sm" onClick={() => window.location.reload()}>{t("staffConsole.newBuild.reload")}</Button>}>
        <span className="font-medium text-ink">{t("staffConsole.newBuild.title")}</span> {t("staffConsole.newBuild.body")}
      </Banner>
    </div>
  );
}
