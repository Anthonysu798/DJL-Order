// CAT-015: the examples a restaurant copies from the template must themselves be cells DJL Order reads, in every language.
import { readMenuCsv } from "@maple/domain";
import { LOCALES } from "@maple/i18n";
import { getTranslator } from "@maple/i18n/server";
import { describe, expect, it } from "vitest";

describe("the menu template's examples", () => {
  it.each(LOCALES)("read without a single problem in %s", (locale) => {
    const t = getTranslator(locale);
    const s = (key: "category" | "item" | "description" | "sizes" | "groups") => `"${t(`menu.csv.sample.${key}`)}"`;
    const r = readMenuCsv(`category;item_name;description;price;size_options;option_groups\n${[s("category"), s("item"), s("description"), "15,95", s("sizes"), s("groups")].join(";")}`);
    expect(r).toMatchObject({ ok: true, errors: [], items: [{ priceCents: 1595 }] });
    if (!r.ok) return;
    expect(r.items[0]?.groups.map((g) => [g.minSelect, g.maxSelect, g.options.map((o) => o.priceDeltaCents)])).toEqual([[1, 1, [0, 300]], [1, 1, [0, 0]], [0, 2, [200, 250]]]);
  });
});
