// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: ordering in a chat assistant. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { chatOrder as source } from "../en-CA/chatOrder.ts";

export const chatOrder = {
  title: "Commander par clavardage",
  metaTitle: "Commandez un repas dans un clavardage",
  metaDescription: "Demandez à ChatGPT ou à Claude un repas des restaurants du coin. Les prix du restaurant, des frais fixes de 1 $, et vous payez toujours sur notre page.",
  examples: "Ce que les gens demandent", pause: "Mettre les exemples en pause", play: "Relancer les exemples", example: "Exemple",
  asks: {
    four: "Des dumplings pour deux, à emporter près de M5V", five: "De la pizza pour quatre à moins de 60 $, livrée à M5V", six: "Qu'est-ce que je peux aller chercher près du Quartier chinois en ce moment ?",
    seven: "Un dîner végétarien à emporter près de King Ouest", eight: "Un thé aux perles près de M5V, moitié moins sucré",
  },
  how: {
    title: "Comment ça marche",
    ask: { title: "Dites ce que vous voulez et où", body: "Un code postal ou un quartier suffit." },
    cart: { title: "Votre assistant prépare le panier", body: "Il cherche des restaurants ouverts et affiche le prix complet." },
    pay: { title: "Payez sur notre page", body: "Vous recevez un lien pour ajouter vos coordonnées et payer." },
  },
} as const satisfies CatalogShape<typeof source>;
