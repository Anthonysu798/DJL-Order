// fr-CA — MACHINE-DRAFTED, not yet reviewed. Site client, nouvelle présentation : la page de recherche, la carte d'un restaurant et ses filtres. Mêmes clés que en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { find as source } from "../en-CA/find.ts";

export const find = {
  title: "Recherche",
  heading: { near: "Restaurants près de {place}", nearYou: "Restaurants près de vous", queryNear: "« {query} » près de {place}", queryNearYou: "« {query} » près de vous" },
  filters: { label: "Filtres", pickup: "Offre les commandes à emporter", delivery: "Offre la livraison" },
  sort: { label: "Trier par", best: "Pertinence", nearest: "Le plus près" },
  card: { minutes: "{minutes} min", range: "{low}–{high} min", pickupOnly: "À emporter seulement", deliveryOnly: "Livraison seulement", fee: "Livraison {fee}" },
  note: {
    flat: "Les prix du menu sont ceux du restaurant. Des frais de service fixes de {fee} par commande.",
    upTo: "Les prix du menu sont ceux du restaurant. Les frais de service sont d'au plus {fee} par commande, et vous les voyez avant de payer.",
    none: "Les prix du menu sont ceux du restaurant.",
  },
  nearby: "Ouvert près de vous",
} as const satisfies CatalogShape<typeof source>;
