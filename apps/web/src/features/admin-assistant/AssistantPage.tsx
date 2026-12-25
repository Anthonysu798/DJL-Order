// /admin/assistant (09 §9a): an ADMIN asks about the network; the answer is written from the live board. The page
// keeps the conversation only while it is open: nothing typed here is stored anywhere.
"use client";
import type { AssistantBudget as Budget, AssistantStatus } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { buttonVariants, PageBody, Panel, StatusChip, type Tone } from "@maple/ui";
import Link from "next/link";
import { AdminHeader, ConsoleEmpty } from "../admin-shell/index.ts";
import { AssistantBudget } from "./AssistantBudget.tsx";
import { AssistantChat } from "./AssistantChat.tsx";

type State = AssistantStatus["state"];
const TONE: Record<State, Tone> = { READY: "success", PRACTICE: "info", NOT_CONNECTED: "warning", OFF: "neutral" };
const READS = ["live", "problems", "stores", "switches", "channels", "database"] as const;

function Unavailable({ state }: { readonly state: "OFF" | "NOT_CONNECTED" }) {
  const t = useT();
  return (
    <Panel>
      {state === "OFF"
        ? <ConsoleEmpty art="ticket" title={t("staffConsole.assistant.off.title")} body={t("staffConsole.assistant.off.body", { key: "ops.ai_assistant" })}
            action={<Link href="/admin/switches" className={buttonVariants({ variant: "secondary" })}>{t("staffConsole.assistant.off.open")}</Link>} />
        : <ConsoleEmpty art="ticket" title={t("staffConsole.assistant.notConnected.title")} body={t("staffConsole.assistant.notConnected.body", { name: "OPS_ASSISTANT_API_KEY" })} />}
    </Panel>
  );
}

export function AssistantPage({ status, budget }: { readonly status: AssistantStatus; readonly budget: Budget | null }) {
  const t = useT();
  const { state } = status;
  return (
    <>
      <AdminHeader title={t("staffConsole.nav.assistant")} subtitle={t("staffConsole.assistant.lead")} actions={<StatusChip tone={TONE[state]}>{t(`staffConsole.assistant.state.${state}`)}</StatusChip>} />
      <PageBody>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
          {state === "OFF" || state === "NOT_CONNECTED" ? <Unavailable state={state} /> : <AssistantChat practice={state === "PRACTICE"} />}
          <div className="flex flex-col gap-6">
            {budget ? <AssistantBudget budget={budget} /> : <Panel title={t("assistantOps.budget.title")}><p className="text-sm text-ink-muted">{t("assistantOps.budget.failed")}</p></Panel>}
            <Panel title={t("staffConsole.assistant.reads.title")}>
              <ul className="flex flex-col gap-2 text-sm text-ink-muted">
                {READS.map((k) => <li key={k} className="flex gap-2"><span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-ink-subtle" />{t(`staffConsole.assistant.reads.${k}`)}</li>)}
              </ul>
            </Panel>
            <Panel title={t("staffConsole.assistant.cannot.title")}>
              <p className="text-sm text-ink-muted">{t("staffConsole.assistant.cannot.body")}</p>
              <p className="mt-3 text-sm text-ink-subtle">{t("staffConsole.assistant.cannot.record")}</p>
            </Panel>
            <Panel title={t("assistantOps.suggests.title")}>
              <p className="text-sm text-ink-muted">{t("assistantOps.suggests.body")}</p>
              <p className="mt-3 text-sm text-ink-muted">{t("assistantOps.suggests.cannot")}</p>
              <p className="mt-3 text-sm text-ink-subtle">{t("assistantOps.suggests.record")}</p>
            </Panel>
          </div>
        </div>
      </PageBody>
    </>
  );
}
