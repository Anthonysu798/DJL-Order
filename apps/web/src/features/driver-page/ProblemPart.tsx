// "I have a problem": tells the restaurant and DJL Order support at once (05 §5). Each kind is sent once; what was sent stays
// on screen so the driver knows someone has it.
"use client";
import type { DriverProblem } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, Button, ChoiceChips, Icon, Sheet } from "@maple/ui";
import { useState } from "react";
import { driverApi } from "./driverApi.ts";
import type { StepProps } from "./PickupStep.tsx";

const KINDS: readonly DriverProblem[] = ["CUSTOMER_NOT_ANSWERING", "WRONG_ADDRESS", "CANT_FIND_BUILDING", "SAFETY"];

export function ProblemPart({ delivery: d, page, blocked }: StepProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<DriverProblem | null>(null);
  const left = KINDS.filter((k) => !d.problems.includes(k));
  const send = async (k: DriverProblem) => {
    setOpen(false);
    setKind(null);
    await page.step((token) => driverApi.problem(token, k), (r) => r);
  };
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-6">
      {d.problems.length > 0 ? (
        <div role="status" className="flex flex-col gap-1 text-[15px]">
          <p className="flex items-start gap-2 text-ink"><Icon icon={AlertIcon} size={18} className="mt-0.5 shrink-0 text-warning" />
            <span><span className="font-medium">{t("driver.page.problem.already")}: </span>{d.problems.map((p) => t(`driver.page.problem.kind.${p}`)).join(" · ")}</span></p>
          <p className="text-ink-muted">{t("driver.page.problem.sent")}</p>
        </div>
      ) : null}
      {left.length > 0 ? <Button shape="key" className="w-full" disabled={blocked} onClick={() => setOpen(true)}>{t("driver.page.problem.open")}</Button> : null}
      {open ? (
        <Sheet busy={page.busy} open plain onOpenChange={(o) => !o && setOpen(false)} side="center" title={t("driver.page.problem.title")} description={t("driver.page.problem.body")} closeLabel={t("common.actions.close")}
          footer={<Button variant="primary" size="lg" shape="key" className="w-full" busy={page.busy} disabled={!kind} onClick={() => kind && void send(kind)}>{t("driver.page.problem.action")}</Button>}>
          <ChoiceChips label={t("driver.page.problem.label")} layout="list" value={kind} onChange={setKind} choices={left.map((k) => ({ value: k, label: t(`driver.page.problem.kind.${k}`) }))} />
        </Sheet>
      ) : null}
    </section>
  );
}
