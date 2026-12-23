// What people ask for and what menus say are different words: "best noodles" must find a pho shop (06 §5.1, EC-003).
// Turns a request into web-search text for Postgres ("spicy ramen or spicy noodles"), which has no brackets, so every
// alternative is written out. It only ever adds matches; an unusual query (quotes, minus signs) goes through unchanged.
const FILLER = new Set(["best", "good", "great", "top", "nice", "tasty", "delicious", "favourite", "favorite", "popular", "cheap", "nearby", "near", "me", "around", "here",
  "some", "any", "a", "an", "the", "for", "place", "places", "restaurant", "restaurants", "food", "dish", "dishes", "meilleur", "meilleure", "meilleurs", "meilleures"]);

// Each family: the general words for it, then the dishes it covers. A dish finds itself, a general word finds them all.
const FAMILIES: ReadonlyArray<{ readonly names: readonly string[]; readonly dishes: readonly string[] }> = [
  { names: ["noodle", "noodles", "nouille", "nouilles", "面", "面条", "麵", "麵條"], dishes: ["noodle", "noodles", "pho", "ramen", "udon", "soba", "vermicelli", "chow mein", "lo mein", "pad thai", "laksa"] },
  { names: ["burger", "burgers", "hamburger", "hamburgers"], dishes: ["burger", "burgers", "hamburger"] },
  { names: ["boba", "bubble tea", "thé aux perles", "奶茶", "珍珠奶茶"], dishes: ["boba", "bubble tea", "milk tea"] },
  { names: ["dumpling", "dumplings", "饺子", "餃子"], dishes: ["dumpling", "dumplings", "gyoza", "wonton", "momo", "pierogi"] },
];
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
    .find(({ name }) => ` ${said} `.includes(` ${name} `));
  if (family) alternatives.push(...family.dishes.map((dish) => ` ${said} `.replace(` ${family.name} `, ` ${dish} `).trim()));
  else {
    const last = words.at(-1) ?? "";
    const other = otherNumber(last);
    if (other) alternatives.push([...words.slice(0, -1), other].join(" "));
  }
  return [...new Set(alternatives)].join(" or ");
}
