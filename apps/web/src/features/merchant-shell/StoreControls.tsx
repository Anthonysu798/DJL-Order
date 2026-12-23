// Busy and Pause (specs/08 §5): how much longer food takes, and how long to stop new orders. Each choice is a server
// command and the result comes back as the new store view.
"use client";
import type { StoreView } from "@maple/contracts";
import { formatClock, useLocale, useT } from "@maple/i18n";
import { BusyIcon, Button, ChevronDownIcon, Icon, PauseIcon, PlayIcon, toast } from "@maple/ui";
import { DropdownMenu } from "radix-ui";
import { useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { useStore } from "./StoreContext.tsx";

/** What the search palette offers in one step; the menus have every choice. */
export const BUSY_MINUTES = 20;
export const PAUSE_MINUTES = 30;
const BUSY_CHOICES = [10, 20, 30] as const;
const PAUSE_CHOICES = [15, 30, 60] as const;
export type BusyMinutes = 0 | (typeof BUSY_CHOICES)[number];
export type PauseFor = (typeof PAUSE_CHOICES)[number] | "day" | "resume";

export function useStoreActions() {
  const { store, status, apply } = useStore();
  const t = useT();
  const [pending, setPending] = useState<"busy" | "pause" | null>(null);
  const run = async (which: "busy" | "pause", path: `/v1/${string}`, body?: unknown) => {
    setPending(which);
    try {
      apply(await apiCall<StoreView>("PUT", path, body));
    } catch (e) {
      toast({ tone: "danger", title: t(e instanceof ApiFailure && e.code === "ROLE_NOT_ALLOWED" ? "shell.errors.roleNotAllowed" : "shell.errors.actionFailed") });
    } finally {
      setPending(null);
    }
  };
  const base = `/v1/merchant/stores/${store.id}` as const;
  return {
    status, pending,
    busy: (minutes: BusyMinutes) => run("busy", `${base}/busy`, { extra_minutes: minutes }),
    pause: (length: PauseFor) => run("pause", `${base}/pause`, { minutes: typeof length === "number" ? length : null, until_resume: length === "resume" }),
    resume: () => run("pause", `${base}/resume`),
  };
}

const item = "flex min-h-12 cursor-pointer items-center rounded-sm px-3 text-[15px] text-ink outline-none data-[highlighted]:bg-sunken";
const menu = "m-menu z-50 min-w-64 rounded-[20px] border border-line bg-raised p-1.5 shadow-pop";
const heading = "px-3 pt-1.5 pb-1 text-[13px] text-ink-subtle";

function BusyMenu({ actions, disabled }: { readonly actions: ReturnType<typeof useStoreActions>; readonly disabled: boolean }) {
  const t = useT();
  const on = actions.status.kind === "busy";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" icon={BusyIcon} busy={actions.pending === "busy"} disabled={disabled} className="flex-1 sm:flex-none">{t("shell.actions.busy")}<Icon icon={ChevronDownIcon} size={15} className="text-ink-subtle" /></Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={menu}>
          <DropdownMenu.Label className={heading}>{t("shell.busy.label")}</DropdownMenu.Label>
          {BUSY_CHOICES.map((m) => <DropdownMenu.Item key={m} className={item} onSelect={() => void actions.busy(m)}>{t("shell.busy.add", { minutes: m })}</DropdownMenu.Item>)}
          {on ? <DropdownMenu.Item className={`${item} border-t border-line`} onSelect={() => void actions.busy(0)}>{t("shell.busy.off")}</DropdownMenu.Item> : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function PauseMenu({ actions, long }: { readonly actions: ReturnType<typeof useStoreActions>; readonly long: boolean }) {
  const t = useT();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" icon={PauseIcon} busy={actions.pending === "pause"} className="flex-1 sm:flex-none">{t("shell.actions.pause")}<Icon icon={ChevronDownIcon} size={15} className="text-ink-subtle" /></Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={menu}>
          <DropdownMenu.Label className={heading}>{t("shell.pause.label")}</DropdownMenu.Label>
          {PAUSE_CHOICES.map((m) => <DropdownMenu.Item key={m} className={item} onSelect={() => void actions.pause(m)}>{t("shell.pause.minutes", { minutes: m })}</DropdownMenu.Item>)}
          {/* Longer pauses are a manager's call (08 §2); the server refuses them from staff too. */}
          {long ? (
            <>
              <DropdownMenu.Item className={item} onSelect={() => void actions.pause("day")}>{t("shell.pause.day")}</DropdownMenu.Item>
              <DropdownMenu.Item className={item} onSelect={() => void actions.pause("resume")}>{t("shell.pause.resume")}</DropdownMenu.Item>
            </>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function StoreControls() {
  const t = useT();
  const { role } = useStore();
  const actions = useStoreActions();
  // Busy and pause only mean something for a store that takes orders.
  if (actions.status.kind === "notLive") return null;
  const paused = actions.status.kind === "paused";
  return (
    <>
      <BusyMenu actions={actions} disabled={paused} />
      {paused
        ? <Button icon={PlayIcon} variant="primary" onClick={() => void actions.resume()} busy={actions.pending === "pause"} className="flex-1 sm:flex-none">{t("shell.actions.resume")}</Button>
        : <PauseMenu actions={actions} long={role !== "STAFF"} />}
    </>
  );
}

/** Five minutes before busy mode ends by itself, ask whether the kitchen still needs it (08 §5). */
export const BUSY_PROMPT_MS = 5 * 60_000;

export function BusyPrompt({ nowMs, onLetEnd }: { readonly nowMs: number; readonly onLetEnd: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { view } = useStore();
  const actions = useStoreActions();
  if (actions.status.kind !== "busy" || !view.busy.until || Date.parse(view.busy.until) - nowMs > BUSY_PROMPT_MS) return null;
  const minutes = BUSY_CHOICES.find((m) => m === view.busy.extra_minutes) ?? BUSY_MINUTES;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md bg-warning-wash px-4 py-2 text-[15px] text-ink shadow-card">
      <p>{t("shell.busy.ending", { time: formatClock(new Date(view.busy.until), locale, view.timezone) })}</p>
      <div className="flex gap-2">
        <Button size="sm" busy={actions.pending === "busy"} onClick={() => void actions.busy(minutes)}>{t("shell.busy.renew")}</Button>
        <Button size="sm" variant="ghost" onClick={onLetEnd}>{t("shell.busy.letEnd")}</Button>
      </div>
    </div>
  );
}
