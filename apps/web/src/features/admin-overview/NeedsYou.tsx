// What waits for a person, most pressing first. Each line says how many and leads to the page where it is handled.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { AlertIcon, buttonVariants, cx, Icon, Panel, StoreIcon, SupportIcon, SwitchIcon, TabletIcon, type IconGlyph } from "@maple/ui";
import Image from "next/image";
import Link from "next/link";

export interface Queued { readonly review: number | null; readonly reply: number | null; readonly urgent: number }
interface Line { readonly id: string; readonly icon: IconGlyph; readonly title: string; readonly body: string; readonly href: string; readonly pressing: boolean }

export function NeedsYou({ live, queued }: { readonly live: LiveNumbers; readonly queued: Queued }) {
  const t = useT();
  const overdue = live.exceptions.reduce((n, x) => n + x.overdue, 0);
  const unwatched = live.stores.filter((s) => s.in_flight > 0 && !s.watching).length;
  const off = live.switches_off.length;
  const lines: Line[] = [];
  if (overdue) lines.push({ id: "overdue", icon: AlertIcon, title: t("staffConsole.overview.needs.overdue", { quantity: overdue }), body: t("staffConsole.overview.needs.overdueBody"), href: "/admin/exceptions", pressing: true });
  if (unwatched) lines.push({ id: "unwatched", icon: TabletIcon, title: t("staffConsole.overview.needs.unwatched", { quantity: unwatched }), body: t("staffConsole.overview.needs.unwatchedBody"), href: "/admin/live", pressing: true });
  if (queued.reply) lines.push({ id: "reply", icon: SupportIcon, title: t("staffConsole.overview.needs.reply", { quantity: queued.reply }),
    body: queued.urgent ? t("staffConsole.overview.needs.replyUrgent", { quantity: queued.urgent }) : t("staffConsole.overview.needs.replyBody"), href: "/admin/support", pressing: queued.urgent > 0 });
  if (queued.review) lines.push({ id: "review", icon: StoreIcon, title: t("staffConsole.overview.needs.review", { quantity: queued.review }), body: t("staffConsole.overview.needs.reviewBody"), href: "/admin/stores", pressing: false });
  if (off) lines.push({ id: "off", icon: SwitchIcon, title: t("staffConsole.overview.needs.off", { quantity: off }), body: t("staffConsole.overview.needs.offBody"), href: "/admin/switches", pressing: false });

  if (lines.length === 0) {
    return (
      <Panel as="section" bodyClassName="flex items-center gap-6">
        <Image src="/console/ticket.webp" alt="" width={112} height={112} className="size-28 shrink-0 mix-blend-multiply" />
        <div className="min-w-0">
          <h2 className="font-display text-[19px] leading-6 font-medium text-ink">{t("staffConsole.overview.needs.none")}</h2>
          <p className="mt-1 max-w-[52ch] text-sm text-ink-subtle">{t("staffConsole.overview.needs.noneBody")}</p>
        </div>
      </Panel>
    );
  }
  return (
    <Panel title={t("staffConsole.overview.needs.title")} bodyClassName="-my-1">
      <ul className="divide-y divide-line">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-3 py-3">
            <span className={cx("grid size-9 shrink-0 place-items-center rounded-sm", l.pressing ? "bg-danger-wash text-danger" : "bg-sunken text-ink-muted")}><Icon icon={l.icon} size={18} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium text-ink">{l.title}</span>
              <span className="block text-sm text-ink-subtle">{l.body}</span>
            </span>
            <Link href={l.href} aria-label={`${t("staffConsole.overview.needs.open")}: ${l.title}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>{t("staffConsole.overview.needs.open")}</Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
