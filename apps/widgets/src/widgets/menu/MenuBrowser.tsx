// The menu before a dish is opened. When the assistant asked for "the cheapest" or "the most ordered", that short list
// comes first and the whole menu is one tap away; otherwise search, sections and the first dishes.
import { useT } from "@maple/i18n/agent";
import { useMemo, useState } from "react";
import { Button, Icon, SearchIcon } from "../../controls/index.ts";
import type { CompactMenu } from "../../payloads/index.ts";
import { CategoryTabs, ItemRow, MenuList } from "./MenuList.tsx";
import { filterMenu, firstItems, rankedItems, type MenuItemModel, type MenuModel } from "./menuModel.ts";

/** A chat card stays short; the rest is one tap away. */
const SHOWN = 6;

interface Props {
  readonly menu: CompactMenu;
  readonly model: MenuModel;
  readonly onOpen: (item: MenuItemModel) => void;
}

function Ranked({ menu, model, onOpen, onAll }: Props & { readonly onAll: () => void }) {
  const t = useT();
  return (
    <>
      <section className="w-section" aria-labelledby="w-ranked-title">
        <h3 id="w-ranked-title" className="w-section__title">{menu.ranked_by ? t(`agent.widget.ranked.${menu.ranked_by}`) : model.storeName}</h3>
        <ul className="w-list">
          {rankedItems(model, menu).slice(0, SHOWN).map(({ item, category }) => <ItemRow key={item.key} item={item} section={category} onOpen={onOpen} />)}
        </ul>
      </section>
      <Button onClick={onAll}>{t("agent.widget.wholeMenu")}</Button>
    </>
  );
}

export function MenuBrowser({ menu, model, onOpen }: Props) {
  const t = useT();
  const [ranked, setRanked] = useState(() => rankedItems(model, menu).length > 0);
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const matching = useMemo(() => filterMenu(model, category, query), [model, category, query]);
  const { shown, hidden } = firstItems(matching, all ? Number.POSITIVE_INFINITY : SHOWN);
  if (ranked) return <Ranked menu={menu} model={model} onOpen={onOpen} onAll={() => setRanked(false)} />;
  return (
    <>
      <div className="w-group-gap">
        <label className="w-search">
          <Icon icon={SearchIcon} />
          <input
            className="w-input" type="search" value={query} onChange={(e) => setQuery(e.currentTarget.value)} maxLength={60}
            aria-label={t("agent.widget.search")} placeholder={t("agent.widget.search")}
          />
        </label>
        <CategoryTabs categories={model.categories} selected={category} onSelect={(id) => { setCategory(id); setAll(false); }} />
      </div>
      <MenuList categories={shown} titles={category === null} onOpen={onOpen} />
      {hidden > 0 && <Button onClick={() => setAll(true)}>{t("agent.widget.showMore", { count: hidden })}</Button>}
    </>
  );
}
