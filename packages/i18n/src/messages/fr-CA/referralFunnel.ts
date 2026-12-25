// fr-CA — MACHINE-DRAFTED, not yet reviewed. Le parcours d’une invitation sur la page des crédits (specs/09 §6.2).
import type { CatalogShape } from "../../translate/index.ts";
import type { referralFunnel as source } from "../en-CA/referralFunnel.ts";

export const referralFunnel = {
  title: "De l’invitation au crédit",
  hint: "Les invitations utilisées au cours des {days} derniers jours, et où chacune en est depuis. L’ouverture d’un lien n’est pas enregistrée : l’inscription est la première étape.",
  period: { label: "Période", days: "{days} jours" },
  step: { JOINED: "Inscrits avec un lien", ORDER_COUNTED: "Première commande comptée", EARNED: "Semaine écoulée, crédit gagné", PAID: "Les deux payés" },
  rate: "{rate} de l’étape précédente",
  waiting: {
    ORDER_COUNTED: "{count, plural, one {# n’a pas encore de commande terminée} other {# n’ont pas encore de commande terminée}}",
    EARNED: "{count, plural, one {# est dans la semaine suivant la commande} other {# sont dans la semaine suivant la commande}}",
    PAID: "{count, plural, one {# n’est pas encore payée} other {# ne sont pas encore payées}}",
  },
  ended: "{count, plural, one {# terminée} other {# terminées}}",
  budget: "{count, plural, one {# invitation ouverte attend} other {# invitations ouvertes attendent}} le budget du mois prochain.",
  undone: "{count, plural, one {# a été payée puis reprise} other {# ont été payées puis reprises}} après un remboursement ou une contestation.",
  money: { title: "Crédits pour les deux personnes", earned: "Gagnés", waiting: "Pas encore payés", paid: "Payés", takenBack: "Repris" },
  refused: {
    title: "Pourquoi des invitations ont pris fin",
    none: "Aucune n’a pris fin sans crédit.",
    reason: {
      PHONE_NOT_CONFIRMED: "Numéro de cellulaire non confirmé",
      FOOD_TOO_LITTLE: "Première commande trop petite",
      NOT_FIRST_ORDER: "Pas leur première commande",
      SAME_PERSON: "Même téléphone, courriel ou carte que la personne qui invite",
      SEEN_BEFORE: "Téléphone, courriel ou carte déjà vus ici",
      OWN_RESTAURANT: "Travaille au restaurant",
      LIMIT: "La personne qui invite a atteint la limite",
      EARNING_STOPPED: "Les gains de l’une des deux personnes sont arrêtés",
      REFUNDED: "Commande remboursée ou contestée",
      ACCOUNT_ENDED: "L’un des comptes a été fermé",
      ACCOUNT_DELETED: "Compte supprimé",
      STAFF: "Refusée par l’équipe",
      OTHER: "Autre raison",
    },
  },
  inviters: {
    title: "Qui amène des gens",
    hint: "Par rang dans la liste, sans nom. La personne derrière une invitation apparaît là où elle est vérifiée.",
    summary: "{total, plural, one {# personne a invité quelqu’un} other {# personnes ont invité quelqu’un}} : {single} avec un ami, {some} avec deux à quatre, {lots} avec cinq ou plus.",
    few: "La liste par rang commence à {min} personnes. En dessous, un rang désignerait l’une d’elles.",
    place: "Rang", joined: "Inscrits", counted: "Commande comptée", paid: "Payés", refused: "Terminées", share: "Part du total",
  },
  empty: { title: "Aucune invitation utilisée pendant cette période", body: "Choisissez une période plus longue." },
  problem: "Ces chiffres n’ont pas pu être chargés. Rien n’a changé.",
} as const satisfies CatalogShape<typeof source>;
