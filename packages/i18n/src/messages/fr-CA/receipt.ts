// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the receipt. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { receipt as source } from "../en-CA/receipt.ts";

export const receipt = {
  title: "Reçu",
  loading: "Chargement de votre reçu…",
  facts: { order: "Numéro de commande", placed: "Commande passée", how: "Type de commande" },
  items: "Articles",
  refunds: "Remboursements",
  actions: { label: "Actions pour ce reçu", help: "Obtenir de l'aide pour cette commande" },
  error: { title: "Impossible de charger votre reçu", body: "Vérifiez votre connexion et réessayez. Votre commande n'est pas touchée." },
  offline: "Vous êtes hors ligne. Le reçu se chargera à votre retour en ligne.",
} as const satisfies CatalogShape<typeof source>;
