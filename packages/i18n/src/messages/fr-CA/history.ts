// fr-CA — MACHINE-DRAFTED, not yet reviewed. Site client, nouvelle présentation : la liste des commandes à /account/orders. Mêmes clés que en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { history as source } from "../en-CA/history.ts";

export const history = {
  title: "Vos commandes",
  lead: { live: "{count, plural, other {# en cours}}", none: "Les plus récentes d'abord", empty: "Rien ici pour l'instant" },
  offline: "Vous êtes hors ligne. Cette liste n'est peut-être pas à jour tant que la connexion n'est pas rétablie.",
  loading: "Chargement de vos commandes",
  live: {
    title: "En cours",
    placed: "Commandée {day}",
    total: "Total",
    track: "Suivre la commande",
    trackLabel: "Suivre votre commande chez {store}. {stage}. Commandée {when}. Total {total}.",
    stage: {
      AWAITING_PAYMENT: "Confirmation du paiement", WAITING_FOR_RESTAURANT: "En attente du restaurant", PREPARING: "En préparation",
      READY_FOR_PICKUP: "Prête à emporter", COURIER_ON_THE_WAY_TO_RESTAURANT: "Livreur en route", OUT_FOR_DELIVERY: "En cours de livraison",
    },
    step: { payment: "Paiement", sent: "Envoyée", preparing: "Préparation", ready: "Prête", done: "Terminée" },
  },
  past: {
    title: "Commandes passées",
    status: { DELIVERED: "Livrée", COMPLETED: "Terminée", CANCELED: "Annulée", REFUNDED: "Remboursée", PAYMENT_ISSUE: "Problème de paiement" },
    again: "Recommander", againFrom: "Recommander chez {store}, comme {day}",
    receipt: "Reçu", receiptFrom: "Reçu de votre commande chez {store}, {day}",
    details: "Détails", detailsFrom: "Détails de votre commande chez {store}, {day}",
    help: "Aide", helpWith: "Obtenir de l'aide pour votre commande chez {store}, {day}",
    more: "Afficher les commandes plus anciennes", moreFailed: "Impossible de charger les commandes plus anciennes. Réessayez.",
    loaded: "{count, plural, one {# commande plus ancienne affichée} other {# commandes plus anciennes affichées}}",
  },
  empty: { title: "Aucune commande pour l'instant", body: "Après votre commande, vous pourrez la suivre ici et retrouver le reçu plus tard.", find: "Trouver quelque chose à manger" },
  failed: { title: "Impossible de charger vos commandes", body: "Vos commandes sont en sécurité. Vérifiez votre connexion, puis réessayez.", retry: "Réessayer", busy: "Chargement…" },
} as const satisfies CatalogShape<typeof source>;
