// Stores with work (the ones that may need a call come first, as the API sorts them) and today's orders by channel.
"use client";
import type { LiveNumbers } from "@maple/contracts";
import { formatElapsed, useT } from "@maple/i18n";
import { cn, EmptyState, Panel, StatusChip, StoreIcon } from "@maple/ui";
import Link from "next/link";
import { useAdminRole } from "../admin-shell/index.ts";

const HEAD = "whitespace-nowrap px-3 py-2.5 text-right text-[13px] font-medium text-ink-subtle";
const CELL = "m-tnum px-3 py-3 text-right text-[15px]";
const first = "pl-0 text-left";
const count = (n: number, bad = false) => cn(CELL, n === 0 ? "text-ink-subtle" : bad ? "font-medium text-danger" : "text-ink");

export function StoreTable({ stores }: { readonly stores: LiveNumbers["stores"] }) {
  const t = useT();
  const role = useAdminRole();
  const mayOpen = role === "OPS" || role === "ADMIN";
  return (
    <Panel title={t("tools.live.stores")} description={t("tools.live.storesHint")} bodyClassName="px-0 pb-0">
      {stores.length === 0 ? <EmptyState compact icon={StoreIcon} title={t("tools.live.noStores")} /> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead><tr className="border-b border-line">
              <th scope="col" className={cn(HEAD, first)}>{t("tools.live.store")}</th><th scope="col" className={HEAD}>{t("tools.live.inFlight")}</th><th scope="col" className={HEAD}>{t("tools.live.waiting")}</th>
              <th scope="col" className={HEAD}>{t("tools.live.late")}</th><th scope="col" className={HEAD}>{t("tools.live.missed")}</th>
              <th scope="col" className={cn(HEAD, "hidden md:table-cell")}>{t("tools.live.accept")}</th><th scope="col" className={cn(HEAD, "hidden pr-0 text-left md:table-cell")}>{t("tools.live.screen")}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {stores.map((s) => (
                <tr key={s.id}>
                  <th scope="row" className={cn("min-w-36 py-3 pr-3 text-[15px] font-medium text-ink", first)}>
                    {mayOpen ? <Link href={`/admin/stores/${s.id}`} className="underline decoration-line-strong underline-offset-4 hover:decoration-ink">{s.name}</Link> : s.name}
                    <span className="block text-sm font-normal text-ink-subtle">{s.city}</span>
                  </th>
                  <td className={count(s.in_flight)}>{s.in_flight}</td><td className={count(s.waiting)}>{s.waiting}</td><td className={count(s.late, true)}>{s.late}</td><td className={count(s.missed, true)}>{s.missed}</td>
                  <td className={cn(CELL, "hidden text-ink md:table-cell")}>{s.accept_seconds === null ? "—" : formatElapsed(s.accept_seconds * 1000)}</td>
                  <td className="hidden py-3 pl-3 md:table-cell"><StatusChip tone={s.watching ? "success" : "warning"}>{t(s.watching ? "tools.live.screenOn" : "tools.live.screenOff")}</StatusChip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export const CHANNELS = ["WEB", "APP", "CHATGPT", "CLAUDE", "OTHER_MCP"] as const;

export function ChannelTable({ channels }: { readonly channels: LiveNumbers["channels"] }) {
  const t = useT();
  const name = (c: string) => { const known = CHANNELS.find((k) => k === c); return known ? t(`board.channel.${known}`) : c; };
  return (
    <Panel title={t("tools.live.channels")} description={t("tools.live.channelsHint")} bodyClassName="px-0 pb-0">
      {channels.length === 0 ? <p className="text-sm text-ink-subtle">{t("tools.live.noChannels")}</p> : (
        <table className="w-full border-collapse">
          <thead><tr className="border-b border-line">
            <th scope="col" className={cn(HEAD, first)}>{t("tools.live.channel")}</th><th scope="col" className={HEAD}>{t("tools.live.carts")}</th>
            <th scope="col" className={HEAD}>{t("tools.live.checkouts")}</th><th scope="col" className={cn(HEAD, "pr-0")}>{t("tools.live.orders")}</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {channels.map((c) => (
              <tr key={c.channel}>
                <th scope="row" className={cn("py-3 pr-3 text-[15px] font-medium text-ink", first)}>{name(c.channel)}</th>
                <td className={count(c.carts)}>{c.carts}</td><td className={count(c.checkouts)}>{c.checkouts}</td><td className={cn(count(c.orders), "pr-0 font-display font-medium")}>{c.orders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
