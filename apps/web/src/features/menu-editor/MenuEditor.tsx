// /m/menu: categories · items · item editor (08 §6). Draft edits publish together; 86 applies to the live menu at once.
"use client";
import type { AvailabilityEntry, DraftOperation, DraftResponse, MenuWire } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner, Button, PageBody, Panel, Sheet, toast } from "@maple/ui";
import { useMemo, useState, type ComponentProps } from "react";
import { MerchantHeader, useStore } from "../merchant-shell/index.ts";
import { CategoryRail } from "./CategoryRail.tsx";
import { CsvImport } from "./CsvImport.tsx";
import { DraftBar } from "./DraftBar.tsx";
import { ItemEditor, type EditorTarget } from "./ItemEditor.tsx";
import { ItemList } from "./ItemList.tsx";
import { MenuTools } from "./MenuTools.tsx";
import { PublishSheet } from "./PublishSheet.tsx";
import { useMediaQuery } from "./useMediaQuery.ts";
import { useMenuDraft } from "./useMenuDraft.ts";

export interface MenuEditorProps {
  readonly draft: DraftResponse | null;
  /** Live menu for STAFF (no draft access). */
  readonly staffMenu: MenuWire | null;
  readonly soldOut: readonly AvailabilityEntry[];
  readonly liveKeys: readonly string[];
  /** Came here to upload a spreadsheet (onboarding step 5). */
  readonly startImport?: boolean;
}

export function MenuEditor(props: MenuEditorProps) {
  const t = useT();
  const { store } = useStore();
  const empty: DraftResponse = { draft_version_id: "", version_no: 1, content_hash: "0".repeat(64), base_version_id: null, review_status: "NONE",
    menu: props.staffMenu ?? { categories: [], items: [], groups: [] }, changes_count: 0, validation: { errors: [], warnings: [] } };
  const state = useMenuDraft(store.id, props.draft ?? empty, props.soldOut);
  const canEdit = props.draft !== null;
  const [importing, setImporting] = useState(canEdit && props.startImport === true);
  const [category, setCategory] = useState<string | null>(null);
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const wide = useMediaQuery("(min-width: 1536px)");
  const liveKeys = useMemo(() => new Set(props.liveKeys), [props.liveKeys]);
  const blocked = useMemo(() => new Set(state.draft.validation.errors.flatMap((e) => (e.stable_key ? [e.stable_key] : []))), [state.draft.validation.errors]);
  const menu = state.draft.menu;
  const selectedKey = target?.kind === "existing" ? target.item.stable_key : null;

  const save = async (ops: DraftOperation[]) => {
    const r = await state.edit(ops);
    if (r instanceof Error) {
      if (r.code !== "REVISION_CONFLICT") toast({ tone: "danger", title: t(r.code === "UNSAFE_TEXT" ? "menu.issue.UNSAFE_TEXT" : "shell.errors.actionFailed") });
      return false;
    }
    if (target?.kind === "existing") {
      const fresh = r.menu.items.find((i) => i.stable_key === target.item.stable_key);
      setTarget(fresh ? { kind: "existing", item: fresh } : null);
    }
    return true;
  };
  const publish = async (jumps: string[], key: string) => {
    const r = await state.publish(jumps, key);
    if (r instanceof Error) { toast({ tone: "danger", title: t(r.code === "PRICE_JUMP_UNCONFIRMED" ? "menu.publish.priceJumps" : "shell.errors.actionFailed") }); return; }
    setPublishOpen(false);
    toast({ tone: r.published ? "success" : "info", title: t(r.status === "IN_REVIEW" ? "menu.publish.review" : r.published ? "menu.publish.done" : "menu.publish.noop") });
  };
  const firstCategory = category ?? [...menu.categories].sort((a, b) => a.sort - b.sort)[0]?.key ?? null;
  const editorTitle = target?.kind === "existing" ? target.item.name : t("menu.editor.newItem");
  const editor = (frame: ComponentProps<typeof ItemEditor>["frame"]) => target ? (
    <ItemEditor key={selectedKey ?? "new"} target={target} menu={menu} pending={state.pending} onSave={save} onUpload={state.uploadImage} photoSrc={state.photoSrc} onClose={() => setTarget(null)} frame={frame} />
  ) : null;

  return (
    <>
      <MerchantHeader title={t("menu.title")} />
      <PageBody>
        {canEdit ? <DraftBar draft={state.draft} pending={state.pending} onPublish={() => setPublishOpen(true)} onDiscard={() => void state.discard()} />
          : <Banner tone="info">{t("menu.errors.managersOnly")}</Banner>}
        <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] 2xl:grid-cols-[220px_minmax(0,1fr)_minmax(400px,460px)]">
          <CategoryRail menu={menu} selected={category} onSelect={setCategory} pending={state.pending}
            onAddCategory={canEdit ? (name) => save([{ op: "upsert_category", category: { temp_key: `tmp:cat-${Date.now().toString(36)}`, name, available_windows: null } }]) : undefined}>
            <MenuTools menu={menu} category={category} canEdit={canEdit} pending={state.pending} liveKeys={liveKeys} soldOut={state.soldOut}
              timeZone={store.timeZone} onSave={save} onSoldOut={(k, until) => void state.markSoldOut("OPTION", k, until)} onImport={() => setImporting(true)} />
          </CategoryRail>
          <ItemList menu={menu} blocked={blocked} category={category} selected={selectedKey} soldOut={state.soldOut} liveKeys={liveKeys}
            timeZone={store.timeZone} canEdit={canEdit} pending={state.pending} photoSrc={state.photoSrc}
            onSelect={(k) => { const item = menu.items.find((i) => i.stable_key === k); if (item && canEdit) setTarget({ kind: "existing", item }); }}
            onAdd={() => firstCategory && setTarget({ kind: "new", categoryKey: firstCategory })}
            onSoldOut={(k, until) => void state.markSoldOut("ITEM", k, until)} />
          {wide && canEdit ? (
            <Panel title={target ? editorTitle : t("menu.items.label")} className="sticky top-20 flex max-h-[calc(100dvh-17rem)] flex-col self-start" bodyClassName="flex min-h-0 flex-1 flex-col px-0 pb-0"
              actions={target ? <Button variant="ghost" size="sm" onClick={() => setTarget(null)}>{t("common.actions.close")}</Button> : undefined}>
              {editor((fields, actions) => (
                <>
                  <div className="min-h-0 flex-1 overflow-y-auto pt-1 pr-2 pb-5">{fields}</div>
                  <div className="border-t border-line py-4">{actions}</div>
                </>
              )) ?? <p className="py-4 text-[15px] text-ink-subtle">{t("menu.editor.pickItem")}</p>}
            </Panel>
          ) : null}
        </div>
      </PageBody>
      {!wide && canEdit ? editor((fields, actions) => (
        <Sheet busy={state.pending} open onOpenChange={(o) => !o && setTarget(null)} closeLabel={t("menu.editor.closeEditor")} title={editorTitle} footer={actions}>{fields}</Sheet>
      )) : null}
      {canEdit ? <CsvImport open={importing} onOpenChange={setImporting} pending={state.pending} onUpload={state.importCsv} /> : null}
      {canEdit ? <PublishSheet open={publishOpen} onOpenChange={setPublishOpen} draft={state.draft} pending={state.pending} onPublish={(j, k) => void publish(j, k)}
        onOpenItem={(k) => { const item = menu.items.find((i) => i.stable_key === k); if (item) { setPublishOpen(false); setTarget({ kind: "existing", item }); } }} /> : null}
    </>
  );
}
