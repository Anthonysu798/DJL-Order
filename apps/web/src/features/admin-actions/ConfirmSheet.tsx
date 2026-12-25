// Every console change: what it does, a written reason, one button that repeats the action (specs/09 §1). When the API
// asks for a fresh code, the same sheet asks for it and then sends the change.
"use client";
import { useT } from "@maple/i18n";
import { Button, Sheet, SheetFault } from "@maple/ui";
import { useState, type ReactNode } from "react";
import { CodeForm } from "./CodeForm.tsx";
import { sayDone } from "./done.ts";
import { TextArea } from "./TextArea.tsx";
import type { AdminAction } from "./useAdminAction.ts";

export interface ConfirmSheetProps {
  readonly title: string;
  readonly effect: ReactNode;
  readonly confirm: string;
  readonly danger?: boolean;
  /** "note" goes to the owner by email; "reason" stays in the audit log. */
  readonly ask: "reason" | "note";
  readonly max: number;
  readonly ready?: boolean;
  /** Said in a green message once the change went through: "Store approved". */
  readonly done?: string;
  readonly action: AdminAction;
  readonly children?: ReactNode;
  readonly onClose: () => void;
  readonly onConfirm: (text: string) => Promise<void>;
}

const MIN = 10;

export function ConfirmSheet({ title, effect, confirm, danger = false, ask, max, ready = true, done, action, children, onClose, onConfirm }: ConfirmSheetProps) {
  const t = useT();
  const [text, setText] = useState("");
  const value = text.trim();
  const close = () => { action.dropCode(); action.clear(); onClose(); };
  const finish = (ok: boolean) => { if (!ok) return; if (done) sayDone(done); onClose(); };
  const send = async () => finish(await action.run(() => onConfirm(value)));
  return (
    <Sheet busy={action.busy} open side="center" tone={danger ? "danger" : "plain"} onOpenChange={(o) => !o && close()} title={title} closeLabel={t("common.actions.close")}
      footer={action.needsCode ? undefined : <>
        <Button variant="ghost" disabled={action.busy} onClick={close}>{t("common.actions.cancel")}</Button>
        <Button variant={danger ? "danger" : "primary"} busy={action.busy} disabled={!ready || value.length < MIN} onClick={() => void send()}>{confirm}</Button>
      </>}>
      {action.needsCode ? (
        <div className="flex flex-col gap-4">
          <p className="text-[15px] text-ink-muted">{t("admin.verify.stepUp")}</p>
          <CodeForm onAccepted={() => void action.afterCode().then(finish)} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {action.error ? <SheetFault>{action.error}</SheetFault> : null}
          <div className="text-[15px] text-ink-muted">{effect}</div>
          {children}
          <TextArea label={t(`admin.${ask}.label`)} hint={t(`admin.${ask}.hint`)} value={text} max={max} onChange={setText} />
        </div>
      )}
    </Sheet>
  );
}
