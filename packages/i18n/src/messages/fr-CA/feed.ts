// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the home feed. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { feed as source } from "../en-CA/feed.ts";

export const feed = {
  title: "Accueil",
  cats: { label: "Types de plats", back: "Faire défiler les types de plats vers l'arrière", forward: "Faire défiler les types de plats vers l'avant" },
  cat: {
    pizza: "Pizza", burgers: "Burgers", sushi: "Sushi", bubbleTea: "Thé aux perles", pho: "Pho", dumplings: "Dumplings", ramen: "Ramen", chicken: "Poulet", tacos: "Tacos",
    curry: "Cari", salads: "Salades", noodles: "Nouilles", fries: "Frites", sandwiches: "Sandwichs", bbq: "BBQ", dessert: "Desserts", coffee: "Café", breakfast: "Déjeuner",
  },
  chips: { label: "Filtres", price: "$ et $$", clear: "Tout effacer" },
  ask: { picked: "Vous avez choisi {food}. Dites-nous où chercher." },
  again: { title: "Commander de nouveau", action: "Recommander" },
  row: { previous: "Précédent", next: "Suivant" },
  quick: { title: "À emporter en {minutes} minutes ou moins" },
  cuisines: { title: "Explorer par cuisine" },
  band: {
    title: "Vous préférez demander ?", lead: "DJL Order fonctionne dans ChatGPT et Claude. Dites ce que vous voulez et où, puis payez sur la page de paiement.",
    chatgpt: "ChatGPT", claude: "Claude", examples: "Exemples de demandes", pause: "Mettre les exemples en pause", play: "Relancer les exemples",
  },
  asks: {
    one: "Deux bols de pho à emporter pour 18 h", two: "De la pizza pour quatre à moins de 60 $, en livraison", three: "Qu'est-ce qui est ouvert pour des dumplings près de M5V ?", four: "Recommande mon dernier thé aux perles",
    five: "Un dîner végétarien à emporter dans 15 minutes", six: "Ajoute un cola à mon panier", seven: "Des restaurants halal qui livrent à M5V ce soir", eight: "Lance une commande de groupe de poulet frit avec deux amis",
  },
  list: { all: "Tous les restaurants", near: "{what} près de {place}", nearYou: "{what} près de vous", matching: "Restaurants correspondants" },
  empty: { body: "Essayez un autre type de plat, ou effacez les filtres pour voir tous les restaurants près de vous.", reset: "Afficher tous les restaurants" },
} as const satisfies CatalogShape<typeof source>;
