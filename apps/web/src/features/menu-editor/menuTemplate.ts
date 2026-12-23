// The spreadsheet a restaurant starts from (specs/02 §5.2): two example rows in the reader's language. Every cell is quoted,
// and the file starts with a byte-order mark so Excel shows accents and Chinese. French Excel expects ";" between columns.
import { MENU_CSV_COLUMN_VALUES } from "@maple/contracts";
import type { Locale, MessageKey } from "@maple/i18n";

type T = (key: MessageKey) => string;
type Row = Readonly<Partial<Record<(typeof MENU_CSV_COLUMN_VALUES)[number], string>>>;

export function menuTemplate(t: T, locale: Locale): string {
  const french = locale === "fr-CA";
  const price = (text: string) => (french ? text.replace(".", ",") : text);
  const rows: readonly Row[] = [
    {
      category: t("menu.csv.sample.category"), item_name: t("menu.csv.sample.item"), description: t("menu.csv.sample.description"), price: price("15.95"),
      size_options: t("menu.csv.sample.sizes"), option_groups: t("menu.csv.sample.groups"), tax_category: "PREPARED_FOOD", allergens: "WHEAT_GLUTEN; SOY",
    },
    { category: t("menu.csv.sample.drinks"), item_name: t("menu.csv.sample.drink"), price: price("3.50"), tax_category: "BEVERAGE", allergens: "NONE", dietary_tags: "VEGAN" },
  ];
  const line = (cells: readonly string[]) => cells.map((c) => `"${c.replaceAll('"', '""')}"`).join(french ? ";" : ",");
  return `\uFEFF${[line(MENU_CSV_COLUMN_VALUES), ...rows.map((r) => line(MENU_CSV_COLUMN_VALUES.map((c) => r[c] ?? "")))].join("\r\n")}\r\n`;
}
