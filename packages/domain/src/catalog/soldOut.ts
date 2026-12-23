// EC-021: an item whose required choice can no longer be filled is sold out, even when the item itself is not marked.
import type { MenuItem, MenuModifierGroup } from "./menu.ts";

export function requiredChoiceSoldOut(item: MenuItem, groups: ReadonlyMap<string, MenuModifierGroup>, unavailableOptions: ReadonlySet<string>): boolean {
  return item.groupKeys.some((key) => {
    const group = groups.get(key);
    if (!group || group.minSelect === 0) return false;
    const left = group.options.filter((o) => !unavailableOptions.has(o.stableKey)).length;
    return left * group.maxQtyPerOption < group.minSelect;
  });
}
