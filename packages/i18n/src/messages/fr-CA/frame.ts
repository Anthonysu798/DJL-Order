// fr-CA — MACHINE-DRAFTED, not yet reviewed. Site client, nouvelle présentation : le cadre autour de chaque page (barre latérale, barre du haut, onglets sur téléphone). Mêmes clés que en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { frame as source } from "../en-CA/frame.ts";

export const frame = {
  nav: {
    order: "Commander", account: "Compte", more: "Plus",
    home: "Accueil", orders: "Commandes", group: "Commander ensemble", credits: "Crédits", addresses: "Adresses", chat: "Commander par clavardage", search: "Recherche",
    collapse: "Réduire la barre latérale", expand: "Agrandir la barre latérale", active: "{count, plural, other {# en cours}}",
  },
  place: { set: "Choisir votre secteur", change: "Recherche près de {place}. Changer de secteur", lead: "Un code postal, un quartier ou une ville suffit. Nous n'avons pas besoin d'une adresse civique pour afficher les restaurants." },
  search: { label: "Chercher des plats, des cuisines et des restaurants" },
  account: { yours: "Votre compte", named: "Votre compte, {name}", signIn: "Se connecter", signInNote: "Commandes, adresses et crédits" },
  receipt: { title: "Ce que coûte une commande", feeAmount: "1,00 $", commission: "Commission du restaurant", commissionAmount: "0 %", total: "Ajouté par commande", thanks: "Merci de votre commande" },
  ticket: {
    track: "Votre commande chez {store} : {stage}. Suivre la commande",
    stage: {
      AWAITING_PAYMENT: "Confirmation du paiement", WAITING_FOR_RESTAURANT: "En attente du restaurant", PREPARING: "En préparation",
      READY_FOR_PICKUP: "Prête à emporter", COURIER_ON_THE_WAY_TO_RESTAURANT: "Livreur en route", OUT_FOR_DELIVERY: "En cours de livraison",
    },
  },
} as const satisfies CatalogShape<typeof source>;
