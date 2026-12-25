// Lieux ouverts et fermés (specs/09 §3.4). MACHINE-DRAFTED, not yet reviewed.
export const areas = {
  provinces: "Provinces et territoires", didOpen: "Lieu ouvert", didClose: "Lieu fermé", didSave: "Lieu enregistré", didTick: "Ligne cochée", didUntick: "Coche retirée",
  figures: { open: "Provinces ouvertes", listed: "{quantity, plural, one {# dans certaines villes seulement} other {# dans certaines villes seulement}}", closed: "Provinces fermées", stores: "Restaurants dans les provinces ouvertes" },
  title: "Lieux", lead: "On ne peut commander que là où un lieu est ouvert. Fermer un lieu masque ses restaurants et arrête les nouveaux paniers et paiements. Les commandes déjà passées, les remboursements et l'aide continuent.",
  closeOnly: "Votre rôle permet de fermer des lieux. Un administrateur les ouvre.", open: "Ouvert", closed: "Fermé", listed: "Ouvert dans certaines villes",
  province: {
    AB: "Alberta", BC: "Colombie-Britannique", MB: "Manitoba", NB: "Nouveau-Brunswick", NL: "Terre-Neuve-et-Labrador", NS: "Nouvelle-Écosse", NT: "Territoires du Nord-Ouest", NU: "Nunavut", ON: "Ontario",
    PE: "Île-du-Prince-Édouard", QC: "Québec", SK: "Saskatchewan", YT: "Yukon",
  },
  stores: "{count, plural, =0 {Aucun restaurant} one {# restaurant} other {# restaurants}}", changed: "Modifié le {time} par {who} : {reason}", nobody: "DJL Order", change: "Modifier", details: "Détails : {place}",
  checklist: "Avant l'ouverture", checkNote: "Cochez une ligne seulement quand l'accord est écrit.", done: "{who}, {time}", tick: "Cocher", untick: "Retirer", tickTitle: "Cocher cette ligne pour {place}?", untickTitle: "Retirer cette ligne pour {place}?",
  tickEffect: "Votre nom et l'heure sont enregistrés. Indiquez ci-dessous où l'accord est conservé.", untickEffect: "Le lieu ne pourra pas rouvrir tant que cette ligne n'est pas cochée.", closeFirst: "Fermez d'abord {place} pour retirer une ligne.",
  check: {
    LEGAL: "Un avocat a donné son accord", TAX: "Un comptable a approuvé les taxes", CITY_LICENCE: "Les permis municipaux sont vérifiés", FOOD_ROLE: "Notre rôle de vendeur d'aliments y est établi",
    QC_BILLING: "La facturation certifiée des restaurants fonctionne avec le point de vente", QC_FRENCH: "Tout est en français", QC_PRIVACY: "L'évaluation de la vie privée est faite",
  },
  taxUnconfirmed: "Taxe provinciale non confirmée. Nous y facturons seulement la TPS sur les repas.",
  cities: "Villes", noCities: "Aucun restaurant pour l'instant et aucune ville avec son propre réglage.", follows: "Suit la province", waits: "Ouvrira avec la province", addCity: "Régler une autre ville", city: "Ville",
  cityTitle: "Régler une ville : {place}", newState: "Passer à",
  choice: { OPEN_ALL: "Ouvert, dans toutes les villes", OPEN_LISTED: "Ouvert, seulement dans les villes que je choisis", CLOSED: "Fermé", OPEN_ALL_NOTE: "Une ville peut quand même être fermée seule.", OPEN_LISTED_NOTE: "Chaque ville reste fermée jusqu'à ce que vous l'ouvriez par son nom." },
  cityChoice: { OPEN: "Ouverte", CLOSED: "Fermée" },
  partOf: "Cet endroit fait partie de {city}. Le changement vaut pour tout {city}.", missing: "Cochez d'abord : {list}",
  impact: "Cela change ce que voient les clients pour {stores, plural, one {# restaurant} other {# restaurants}}, avec {carts, plural, one {# panier ouvert} other {# paniers ouverts}}.", impactNone: "Aucun restaurant n'apparaît ni ne disparaît.", impactLoading: "Calcul du nombre de restaurants…", impactFailed: "Impossible de compter les restaurants; le changement doit attendre.", cityShort: "Tapez le nom de la ville, au moins 2 lettres.",
  confirmOpen: "Ouvrir maintenant", confirmClose: "Fermer maintenant", save: "Enregistrer",
  signUp: { closed: "DJL Order n'est pas encore ouvert à {city}. Vous pouvez terminer votre configuration et nous la gardons, mais votre restaurant ne pourra pas être en ligne avant notre ouverture là-bas.", waitlist: "M'écrire à l'ouverture" },
} as const;
