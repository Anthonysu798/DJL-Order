// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: addresses. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { places as source } from "../en-CA/places.ts";

export const places = {
  title: "Adresses",
  lead: "Enregistrées pour la livraison. Cette liste montre seulement la ville et la première moitié du code postal. Vous voyez l'adresse complète quand vous la modifiez et au paiement.",
  add: "Ajouter une adresse",
  close: "Fermer le formulaire d'adresse",
  back: "Retour aux adresses",
  loading: "Chargement de vos adresses",
  other: "Autre",
  empty: { title: "Aucune adresse enregistrée", body: "Ajoutez-en une et elle sera prête à choisir à votre prochaine commande en livraison." },
  label: {
    legend: "Nom", home: "Maison", work: "Travail", other: "Autre",
    name: "Nom (facultatif)", nameHint: "Par exemple Chalet ou Parents. Votre assistant peut utiliser ce nom.",
  },
  form: {
    street: "Adresse municipale", streetExample: "120, rue King Ouest",
    unit: "Unité (facultatif)", unitExample: "1804",
    city: "Ville", cityExample: "Toronto",
    province: "Province ou territoire",
    postal: "Code postal", postalExample: "M5V 2T6",
    notes: "Notes de livraison", optional: "(facultatif)", notesExample: "Code de l'interphone, entrée, où laisser la commande",
  },
  makeDefault: { label: "En faire mon adresse par défaut", hint: "Proposée en premier au paiement." },
  saving: "Enregistrement",
  saved: "Adresse enregistrée",
  updated: "Adresse mise à jour",
  savedNotDefault: "L'adresse est enregistrée, mais nous n'avons pas pu la définir par défaut. Réessayez à partir de la liste.",
  offline: "Vous êtes hors ligne. Reconnectez-vous, puis réessayez. Rien n'a été modifié.",
  remove: {
    title: "Supprimer cette adresse?",
    body: "{address} ne sera plus proposée au paiement ni à votre assistant. Les commandes déjà passées ne changent pas.",
    keep: "La garder",
  },
  province: {
    AB: "Alberta", BC: "Colombie-Britannique", MB: "Manitoba", NB: "Nouveau-Brunswick", NL: "Terre-Neuve-et-Labrador", NS: "Nouvelle-Écosse", NT: "Territoires du Nord-Ouest",
    NU: "Nunavut", ON: "Ontario", PE: "Île-du-Prince-Édouard", QC: "Québec", SK: "Saskatchewan", YT: "Yukon",
  },
} satisfies CatalogShape<typeof source>;
