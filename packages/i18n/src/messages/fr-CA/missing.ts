// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the not-found page. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { missing as source } from "../en-CA/missing.ts";

export const missing = {
  title: "Page introuvable",
  body: "Le lien est peut-être périmé ou mal saisi, ou la page appartient à un autre compte.",
  bodyCustomer: "Le lien est peut-être périmé ou mal saisi, ou la page appartient à un autre compte. Si vous cherchiez une commande, connectez-vous avec le compte qui l'a passée.",
  home: "Aller à l'accueil",
  orders: "Voir vos commandes",
} as const satisfies CatalogShape<typeof source>;
