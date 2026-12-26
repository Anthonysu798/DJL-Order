// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: checkout. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { pay as source } from "../en-CA/pay.ts";

export const pay = {
  title: "Paiement",
  help: "Aide",
  back: "Retour à {store}",
  how: {
    title: "Comment la recevoir",
    pickupAt: "À emporter chez {store}",
    delivery: "Livraison à votre porte",
  },
  order: {
    items: "{count, plural, one {# article} other {# articles}}",
    sub: "{mode} · {items}",
  },
  bill: { title: "Votre addition" },
  payment: {
    next: "Appuyez sur Payer pour ouvrir le formulaire de paiement sécurisé. Vous y entrez les détails de votre carte.",
    cap: "Vous ne serez pas débité avant que le restaurant accepte.",
  },
} as const satisfies CatalogShape<typeof source>;
