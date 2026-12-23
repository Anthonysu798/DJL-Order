// What people ask for and what menus say are different words: "best noodles" must find a pho shop (06 §5.1, EC-003).
// Turns a request into web-search text for Postgres ("spicy ramen or spicy noodles"), which has no brackets, so every
// alternative is written out. It only ever adds matches; an unusual query (quotes, minus signs) goes through unchanged.
const FILLER = new Set(["best", "good", "great", "top", "nice", "tasty", "delicious", "favourite", "favorite", "popular", "cheap", "nearby", "near", "me", "around", "here",
  "some", "any", "a", "an", "the", "for", "place", "places", "restaurant", "restaurants", "food", "dish", "dishes", "meilleur", "meilleure", "meilleurs", "meilleures"]);

// Each family: the general words for it, then the dishes it covers. A dish finds itself, a general word finds them all.
const FAMILIES: ReadonlyArray<{ readonly names: readonly string[]; readonly dishes: readonly string[] }> = [
  { names: ["noodle soup", "noodle soups", "soup noodles", "soupe aux nouilles", "汤面", "湯麵", "汤粉", "湯粉"], dishes: ["noodle soup", "soup noodles", "pho", "ramen", "udon", "wonton soup", "laksa"] },
  { names: ["soup", "soups", "soupe", "soupes", "汤", "湯"], dishes: ["soup", "soups", "pho", "ramen", "congee", "laksa", "tom yum", "broth"] },
  { names: ["congee", "porridge", "粥"], dishes: ["congee", "porridge", "jook"] },
  { names: ["fried rice", "炒饭", "炒飯"], dishes: ["fried rice"] },
  { names: ["bread", "面包", "麵包"], dishes: ["bread", "bakery", "bun"] }, // 面包 is bread, not noodles
  { names: ["fried chicken", "炸鸡", "炸雞"], dishes: ["fried chicken", "chicken wings"] },
  { names: ["pizza", "披萨", "比萨", "披薩"], dishes: ["pizza"] },
  { names: ["sushi", "寿司", "壽司"], dishes: ["sushi", "sashimi", "maki"] },
  { names: ["chinese", "chinois", "chinoise", "中餐", "中国菜", "中國菜", "中菜"], dishes: ["chinese", "cantonese", "sichuan", "taiwanese", "dim sum"] },
  { names: ["vietnamese", "vietnamien", "vietnamienne", "越南"], dishes: ["vietnamese", "pho"] },
  { names: ["japanese", "japonais", "japonaise", "日本菜", "日本料理", "日料"], dishes: ["japanese", "sushi", "ramen"] },
  { names: ["korean", "coréen", "coréenne", "韩国菜", "韓國菜", "韩餐", "韓餐"], dishes: ["korean"] },
  { names: ["thai", "thaï", "thaïlandais", "泰国菜", "泰國菜", "泰餐"], dishes: ["thai"] },
  { names: ["indian", "indien", "indienne", "印度菜"], dishes: ["indian"] },
  { names: ["noodle", "noodles", "nouille", "nouilles", "面条", "麵條", "面", "麵"], dishes: ["noodle", "noodles", "pho", "ramen", "udon", "soba", "vermicelli", "chow mein", "lo mein", "pad thai", "laksa"] },
  { names: ["burger", "burgers", "hamburger", "hamburgers", "汉堡", "漢堡"], dishes: ["burger", "burgers", "hamburger"] },
  { names: ["boba", "bubble tea", "thé aux perles", "奶茶", "珍珠奶茶"], dishes: ["boba", "bubble tea", "milk tea"] },
  { names: ["dumpling", "dumplings", "饺子", "餃子"], dishes: ["dumpling", "dumplings", "gyoza", "wonton", "momo", "pierogi"] },
];
const CJK = /[\u3400-\u9FFF]/;
const PLAIN = /^[\p{L}\p{N}\p{M} ,.!?'’]+$/u;

const wordsOf = (text: string): string[] => text.toLowerCase().replace(/[,.!?]/g, " ").split(/\s+/).filter(Boolean);
/** Only for the simple English plural; menus mix "taco" and "tacos". */
const otherNumber = (word: string): string | null =>
  !/^[a-z]{4,}$/.test(word) || word.endsWith("ss") ? null : word.endsWith("s") ? word.slice(0, -1) : `${word}s`;

export function dishSearchText(query: string): string {
  const all = wordsOf(query);
  if (!PLAIN.test(query) || all.includes("or")) return query;
  const kept = all.filter((w) => !FILLER.has(w));
  const words = kept.length > 0 ? kept : all; // "The Best Place" may be a restaurant's name
  const said = words.join(" ");
  const alternatives = [all.join(" "), said];
  const family = FAMILIES.flatMap((f) => f.names.map((name) => ({ name, dishes: f.dishes })))
    .sort((a, b) => b.name.length - a.name.length)
    .find(({ name }) => CJK.test(name) ? said.includes(name) : ` ${said} `.includes(` ${name} `));
  // EC-238: Chinese has no spaces, so "想吃热汤面" is searched as the dishes it means, without the words around them.
  if (family && CJK.test(family.name)) alternatives.push(...family.dishes);
  else if (family) alternatives.push(...family.dishes.map((dish) => ` ${said} `.replace(` ${family.name} `, ` ${dish} `).trim()));
  else {
    const last = words.at(-1) ?? "";
    const other = otherNumber(last);
    if (other) alternatives.push([...words.slice(0, -1), other].join(" "));
  }
  return [...new Set(alternatives)].join(" or ");
}
