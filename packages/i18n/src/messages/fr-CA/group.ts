// fr-CA — MACHINE-DRAFTED, not yet reviewed. Commandes de groupe (03 CART-015).
import type { CatalogShape } from "../../translate/index.ts";
import type { group as source } from "../en-CA/group.ts";

export const group = {
  host: {
    title: "Commander ensemble", lead: "Partagez un lien. Vos amis ajoutent leurs plats à ce panier et vous payez toute la commande.", start: "Commander ensemble",
    formTitle: "Commander ensemble", formLead: "Vos amis ouvrent le lien, écrivent un prénom et choisissent. Aucun compte requis.", settingsTitle: "Réglages du groupe",
    name: "Votre prénom", nameHint: "Vos amis le voient.", limit: "Limite par personne", limitHint: "Plats avant les taxes. Laissez vide pour ne pas fixer de limite.", limitInvalid: "Entrez un montant de 1 $ à 500 $, ou laissez vide.",
    time: "Temps pour choisir", minutes: "{count, plural, one {# minute} other {# minutes}}", hours: "{count, plural, one {# heure} other {# heures}}", keepTime: "Ne pas changer",
    create: "Obtenir le lien", save: "Enregistrer", close: "Fermer", link: "Lien pour vos amis", copy: "Copier le lien", copied: "Lien copié", copyFailed: "La copie n'a pas fonctionné. Sélectionnez le lien et copiez-le.", share: "Partager", qr: "Code QR du lien",
    linkGone: "Nous n'affichons le lien qu'une fois. Si vous ne l'avez plus, créez-en un nouveau.", newLink: "Créer un nouveau lien",
    until: "Vos amis peuvent choisir jusqu'à {time}", closed: "Le choix est terminé. Vous pouvez passer au paiement.", limitIs: "Jusqu'à {amount} par personne", settings: "Réglages", stop: "Arrêter le choix", again: "Donner 30 minutes de plus",
    people: "Amis", nobody: "Personne ne s'est encore joint.", choosing: "En train de choisir", done: "Terminé", dishes: "{count, plural, =0 {Aucun plat} one {# plat} other {# plats}}", soldOut: "Un plat est épuisé",
    remove: "Retirer", removeName: "Retirer {name}", removeTitle: "Retirer {name} ?", removeBody: "Ses plats quittent le panier. Cette personne peut revenir avec le lien tant que vous n'en créez pas un nouveau.", keep: "Garder",
    resetTitle: "Créer un nouveau lien ?", resetBody: "L'ancien lien cesse de fonctionner. Les amis que vous ne gardez pas partent, et leurs plats aussi.", resetWho: "Qui reste", resetNo: "Garder l'ancien lien",
    you: "Vous", dishesOf: "Plats de {name}", waiting: "{count, plural, one {# ami choisit encore.} other {# amis choisissent encore.}}",
  },
  friend: {
    metaTitle: "Commande de groupe", invite: "{organizer} vous invite à commander", from: "De {store}. {organizer} paie toute la commande.", name: "Votre prénom", nameHint: "Les autres le voient, et il figure sur votre sac.", join: "Se joindre",
    until: "Choisissez jusqu'à {time}", limit: "Jusqu'à {amount} de plats par personne, avant les taxes", limitLeft: "Vos plats : {amount} sur {limit}", yours: "Vos plats", yoursTotal: "Vos plats, avant les taxes", none: "Vous n'avez encore rien choisi.", choose: "Choisissez dans le menu ci-dessous.",
    everyone: "Tout le monde", organizer: "Organise la commande", you: "Vous", nothing: "Rien pour l'instant", done: "Terminé", choosing: "Choisit", imDone: "J'ai fini de choisir", imDoneHint: "{organizer} saura que vous êtes prêt. Vous pouvez encore changer vos plats.",
    menu: "Menu", added: "{name} ajouté à vos plats", loading: "Ouverture de la commande de groupe…",
    closedTitle: "Le choix est terminé", closedBody: "{organizer} termine la commande. Vos plats en font partie.", payingTitle: "{organizer} est en train de payer", payingBody: "Les plats ne peuvent plus changer. Cette page se met à jour toute seule.",
    orderedTitle: "Commandé", orderedReady: "Prêt vers {time}", orderedWait: "En attente de l'acceptation du restaurant.", notOrderedTitle: "Pas commandé", notOrderedBody: "Cette commande n'a pas abouti. Demandez à {organizer} ce qui s'est passé.",
    invalidTitle: "Ce lien ne fonctionne pas", invalidBody: "La commande de groupe est peut-être fermée, ou il existe un lien plus récent. Demandez à la personne qui l'a envoyé.", browse: "Trouver un restaurant", errorTitle: "La page ne s'est pas chargée", errorBody: "Vérifiez votre connexion et réessayez.", menuFailed: "Le menu ne s'est pas chargé.", stale: "Pas à jour. Nouvel essai…",
  },
  errors: {
    name: "Utilisez un prénom, sans lien ni numéro de téléphone.", taken: "Quelqu'un utilise déjà ce nom ici. Ajoutez une initiale.", full: "Ce groupe est complet.", limit: "C'est au-dessus de la limite par personne.", max: "La commande a atteint le maximum du restaurant.", closed: "Le choix vient de se terminer. Rien n'a changé.",
    soldOut: "Ce plat vient d'être épuisé. Choisissez autre chose.", paused: "Ce restaurant ne prend pas de commandes en ce moment.", rate: "Trop d'essais. Attendez un moment, puis réessayez.", offline: "Vous êtes hors ligne. Reconnectez-vous et réessayez.", generic: "Cela n'a pas fonctionné. Réessayez.",
  },
  chat: {
    started: "Donnez join_url à la personne pour qu'elle l'envoie à ses amis. Ils choisissent sur cette page et apparaissent dans get_cart sous for_person. Quand tout le monde a fini, continuez avec quote_order.",
    running: "Ce panier a déjà une commande de groupe; son lien a été donné au départ. S'il est perdu, rappelez avec new_link: true; l'ancien lien cesse alors de fonctionner. Utilisez get_cart pour voir les plats des amis, puis quote_order.",
  },
} as const satisfies CatalogShape<typeof source>;
