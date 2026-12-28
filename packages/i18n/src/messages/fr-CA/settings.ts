// fr-CA (machine-drafted, flagged for review).
import { cuisineTag } from "./cuisines.ts";

export const settings = {
  title: "Paramètres",
  profile: { title: "Profil du restaurant", hint: "Ce que les clients et les assistants IA voient de votre restaurant.", name: "Nom du restaurant", description: "Brève description",
    descriptionHint: "300 caractères max. Sans liens, numéros de téléphone ni promotions.", pickup: "Instructions de cueillette", pickupHint: "Où vous trouver, p. ex. « Comptoir au fond, sonnez la cloche ».",
    cuisine: "Cuisine", cuisineHint: "Jusqu'à 5.", phone: "Téléphone du restaurant", phoneHint: "Les livreurs et DJL Order appellent ce numéro. Un nouveau numéro doit être vérifié de nouveau.", phoneOwner: "Seul un propriétaire peut modifier ce numéro." },
  devices: { title: "Écrans de commandes", body: "Tous les écrans où Aujourd’hui ou le tableau des commandes est ouvert. Si aucun n’est ouvert à l’arrivée d’une commande, nous envoyons un texto.", none: "Aucun écran. Ouvrez le tableau des commandes sur votre tablette et il apparaîtra ici.", setUp: "Faire de cet écran la tablette du restaurant", tablet: "Tablette du restaurant", receiving: "Reçoit les commandes", onShift: "En service", lastSeen: "Vu le {when}", never: "Jamais ouvert", remove: "Retirer", removeOne: "Retirer {name}", removeTitle: "Retirer {name} ?", removeBody: "Une tablette du restaurant est déconnectée aussitôt. Les autres écrans quittent seulement cette liste ; pour retirer l’accès à quelqu’un, modifiez votre équipe.", setUpTitle: "Utiliser cet écran comme tablette du restaurant ?", setUpBody: "Vous serez déconnecté ici. Cet écran pourra gérer les commandes et les articles épuisés de {store}, mais pas les menus, l’équipe, les paiements ni les réglages. Retirez-le ici s’il est perdu.", setUpConfirm: "Configurer la tablette", loadFailed: "Impossible de charger les écrans." },
  delivery: { title: "Livraison", body: "Les changements s'appliquent aux nouvelles commandes. Celles déjà passées ne changent pas.", loadFailed: "Impossible de charger vos paramètres de livraison.", save: "Enregistrer la livraison", saved: "Paramètres de livraison enregistrés", needOne: "Gardez la cueillette ou la livraison active pour que les clients puissent commander." },
  alerts: { title: "Alertes par texto", body: "Nous textons ces numéros quand une commande attend, qu’une commande est manquée ou que le restaurant se met en pause.", none: "Aucun numéro : les textos vont au téléphone du restaurant.",
    label: "Numéro de cellulaire", add: "Ajouter", added: "Nous texterons le numéro se terminant par {last4}.", remove: "Retirer", removeOne: "Retirer le numéro se terminant par {last4}", removed: "Le numéro se terminant par {last4} ne recevra plus de textos.",
    codeHint: "Entrez le code à 6 chiffres texté au numéro se terminant par {last4}.", check: "Confirmer le numéro", already: "Ce numéro reçoit déjà les textos.",
    loadFailed: "Impossible de charger les numéros." },
  ordering: { title: "Commandes", hint: "Comment les commandes vous parviennent et leur délai.", prep: "Temps de préparation habituel", prepUnit: "min", prepLabel: "Temps de préparation habituel (min)",
    accept: "Délai pour accepter une commande", acceptHint: "Si personne n'accepte à temps, la commande est annulée et le client n'est pas facturé.", acceptUnit: "s",
    minOrder: "Commande minimale", minOrderHint: "Avant taxes et frais. Laissez 0 $ pour aucun minimum.", pickupOn: "Accepter les commandes pour emporter",
    callOn: "Nous appeler quand une commande attend", callHint: "Le téléphone du restaurant sonne une fois si personne ne prend la commande en 90 secondes." },
  readOnly: { title: "Géré par DJL Order", status: "Statut", timezone: "Fuseau horaire", source: "Les commandes vont à", sourceDirect: "Ce tableau de bord", sourcePos: "Votre caisse", location: "Emplacement" },
  save: "Enregistrer", saved: "Paramètres enregistrés", unsaved: "Modifications non enregistrées", discard: "Annuler les modifications",
  errors: { conflict: "Quelqu'un d'autre a modifié ces paramètres. La dernière version est chargée. Vérifiez et enregistrez à nouveau.", unsafe: "Retirez les liens, coordonnées ou instructions du texte.",
    invalid: "Vérifiez les champs indiqués." },
  cuisineTag,
} as const;
