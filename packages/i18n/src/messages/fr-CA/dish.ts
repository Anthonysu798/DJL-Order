// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the dish page and sheet. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { dish as source } from "../en-CA/dish.ts";

export const dish = {
  add: "Ajouter",
  included: "Inclus",
  chosen: "Choisi",
  picked: "{chosen} sur {max}",
  noteCount: "{used}/{max}",
} as const satisfies CatalogShape<typeof source>;
