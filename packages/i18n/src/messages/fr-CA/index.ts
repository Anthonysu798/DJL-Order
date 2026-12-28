// fr-CA — MACHINE-DRAFTED, not yet reviewed (MACHINE_DRAFTED in locale/locales.ts). Required complete before Quebec.
import type { CatalogShape } from "../../translate/index.ts";
import type { Catalog } from "../en-CA/index.ts";
import { admin } from "./admin.ts";
import { auth } from "./auth.ts";
import { hours } from "./hours.ts";
import { menu } from "./menu.ts";
import { settings } from "./settings.ts";
import { onboarding } from "./onboarding.ts";
import { team } from "./team.ts";
import { checkout } from "./checkout.ts";
import { payments } from "./payments.ts";
import { pos } from "./pos.ts";
import { agent } from "./agent.ts";
import { board } from "./board.ts";
import { notify } from "./notify.ts";
import { refund } from "./refund.ts";
import { driver } from "./driver.ts";
import { couriers } from "./couriers.ts";
import { account } from "./account.ts";
import { cards } from "./cards.ts";
import { track } from "./track.ts";
import { tools } from "./tools.ts";
import { incidents } from "./incidents.ts";
import { books } from "./books.ts";
import { connect } from "./connect.ts";
import { safety } from "./safety.ts";
import { passkeys } from "./passkeys.ts";
import { access } from "./access.ts";
import { areas } from "./areas.ts";
import { waitlist, waitlistConsole } from "./waitlist.ts";
import { shop } from "./shop.ts";
import { group } from "./group.ts";
import { growth, growthConsole } from "./growth.ts";
import { landing } from "./landing.ts";
import { legal } from "./legal.ts";
import { staffConsole } from "./staffConsole.ts";
import { inbox } from "./inbox.ts";
import { systemFleet } from "./systemFleet.ts";
import { assistantOps } from "./assistantOps.ts";
import { referralFunnel } from "./referralFunnel.ts";
import { staffSession } from "./staffSession.ts";
// The customer site in the new look: one namespace per screen.
import { frame } from "./frame.ts";
import { feed } from "./feed.ts";
import { find } from "./find.ts";
import { store } from "./store.ts";
import { dish } from "./dish.ts";
import { bag } from "./bag.ts";
import { pay } from "./pay.ts";
import { tracking } from "./tracking.ts";
import { receipt } from "./receipt.ts";
import { help } from "./help.ts";
import { helpChat } from "./helpChat.ts";
import { signin } from "./signin.ts";
import { verify } from "./verify.ts";
import { signup } from "./signup.ts";
import { gate } from "./gate.ts";
import { missing } from "./missing.ts";
import { profile } from "./profile.ts";
import { places } from "./places.ts";
import { wallet } from "./wallet.ts";
import { lang } from "./lang.ts";
import { security } from "./security.ts";
import { alerts } from "./alerts.ts";
import { history } from "./history.ts";
import { credit } from "./credit.ts";
import { groupOrder } from "./groupOrder.ts";
import { chatOrder } from "./chatOrder.ts";
import { plainPages } from "./plainPages.ts";

export const frCA = {
  common: {
    appName: "DJL Order",
    actions: { save: "Enregistrer", cancel: "Annuler", close: "Fermer", retry: "Réessayer", confirm: "Confirmer", back: "Retour", edit: "Modifier", delete: "Supprimer", search: "Rechercher", filter: "Filtrer", clear: "Effacer", export: "Exporter", more: "Plus" },
    order: { up: "Monter {name}", down: "Descendre {name}", place: "{name} est maintenant en position {position} sur {quantity}" },
    offlinePage: { title: "Vous êtes hors ligne", body: "Cette page a besoin d'une connexion. Vérifiez votre Wi-Fi ou vos données mobiles, puis réessayez." },
    states: { downloadFailed: "Le téléchargement a échoué. Vérifiez votre connexion et que votre session est toujours ouverte, puis réessayez.",
      loading: "Chargement…", offline: "Vous êtes hors ligne. La connexion reprendra automatiquement.", reconnecting: "Reconnexion…",
      errorTitle: "Cela n'a pas fonctionné", errorBody: "Rien n'a été modifié. Réessayez ou contactez le soutien DJL Order si cela continue.", keepTrying: "Cette page réessaie d’elle-même.",
      emptyTitle: "Rien pour l'instant", saved: "Enregistré", comingIn: "Cette page arrive à l'étape {milestone}.", stale: "Données de {time}. Actualisation…",
    },
    money: { total: "Total", subtotal: "Sous-total", serviceFee: "Frais de service", delivery: "Livraison", tax: "Taxes", tip: "Pourboire", discount: "Rabais", credit: "Crédit DJL" },
    messages: "Messages",
    charts: { viewTable: "Voir en tableau" },
    machineDrafted: "Cette langue a été traduite automatiquement et est en cours de révision.", notFound: { title: "Page introuvable", body: "Ce lien est peut-être périmé ou mal saisi. Rien n'a été modifié.", home: "Aller à DJL Order" }, chartSegment: "{label} : {value} {unit}, {share}",
    language: "Langue", languageChanged: "Langue : {language}",
  },
  shell: {
    skipToContent: "Aller au contenu",
    nav: {
      label: "Principal", search: "Recherche", groupDaily: "Au quotidien", groupManage: "Gestion", today: "Aujourd'hui", orders: "Commandes", menu: "Menu", hours: "Heures", finance: "Finances", team: "Équipe", settings: "Paramètres",
      adminLive: "En direct", adminStores: "Restaurants", adminExceptions: "Exceptions", adminCapabilities: "Interrupteurs", adminSupport: "Soutien", adminFees: "Frais", adminFinance: "Finances",
    },
    collapse: "Réduire le menu", expand: "Développer le menu",
    store: { switcher: "Restaurant", allStores: "Tous les restaurants" },
    period: { label: "Période", today: "Aujourd'hui", last7: "7 derniers jours", last30: "30 derniers jours" },
    status: { open: "Ouvert · commandes acceptées", busy: "Occupé · +{minutes} min", paused: "En pause jusqu'à {time}", pausedOpen: "En pause jusqu’à la reprise", closed: "Fermé · ouvre à {time}", offline: "Hors ligne · reconnexion", setup: "Configuration · pas en ligne", review: "En révision · pas en ligne", stopped: "Commandes désactivées" },
    busy: { label: "Combien de temps de plus?", add: "Ajouter {minutes} min pendant une heure", off: "Retour à la normale", ending: "Le mode occupé se termine à {time}. Toujours occupé?", renew: "Garder une heure de plus", letEnd: "Laisser terminer" },
    pause: { label: "Arrêter les nouvelles commandes", minutes: "Pendant {minutes} min", day: "Pour le reste de la journée", resume: "Jusqu’à ce que je reprenne" },
    actions: { busy: "Occupé", pause: "Pause", resume: "Reprendre les commandes", eightySix: "Épuisé" },
    connection: { live: "En direct", stale: "En retard", down: "Déconnecté" },
    command: { open: "Rechercher ou aller à…", placeholder: "Code de commande, article ou page", empty: "Aucun résultat. Essayez un code comme K7P-2QX.", shortcut: "Appuyez sur {key} pour rechercher", groupPages: "Aller à", groupActions: "Restaurant", groupOrders: "Commandes", openOrder: "Ouvrir la commande {code}", busyFor: "Occupé pendant {minutes} min", pauseFor: "Pause des commandes pendant {minutes} min" },
    errors: { roleNotAllowed: "Votre rôle ne permet pas cette action. Demandez à un gestionnaire.", actionFailed: "Échec de l'action. Rien n'a changé. Réessayez." },
    preferences: "Préférences",
    sampleStore: "Restaurant d'exemple",
    account: { signOut: "Se déconnecter", language: "Langue" },
  },
  orders: {
    lanes: { new: "Nouvelles", preparing: "En préparation", ready: "Prêtes", outForDelivery: "En livraison" },
    fulfillment: { pickup: "À emporter", delivery: "Livraison" },
    route: { label: "Progression de la commande", new: "Nouvelle", preparing: "En préparation", ready: "Prête", pickedUp: "Récupérée", onTheWay: "En route", delivered: "Livrée" },
    channel: { chatgpt: "ChatGPT", claude: "Claude", web: "Web", other: "Autres assistants" },
    card: { acceptLabel: "Temps pour accepter", items: "{count, plural, one {# article} other {# articles}}", promised: "Prête pour {time}", age: "En attente depuis {elapsed}", acceptBy: "Accepter d'ici {elapsed}" },
    actions: { accept: "Accepter", acceptWithChanges: "Accepter avec modifications", reject: "Refuser", markReady: "Marquer prête", handOff: "Remise faite", startPrep: "Commencer" },
    empty: { new: "Aucune nouvelle commande. Elles apparaissent ici avec un son.", preparing: "Rien en préparation.", ready: "Rien en attente de ramassage.", outForDelivery: "Aucune livraison en route." },
  },
  today: {
    title: "Aujourd'hui",
    notLive: { setupTitle: "Votre restaurant n'est pas encore en ligne", setupBody: "Terminez la configuration, puis soumettez-le pour révision. Les clients et les assistants IA ne le voient pas avant sa mise en ligne.", reviewTitle: "Votre restaurant est en révision", reviewBody: "Nous vérifions vos informations. Vous pouvez continuer à modifier votre menu et vos heures.", continue: "Continuer la configuration" },
    store: { hours: "Heures aujourd'hui", closedToday: "Fermé aujourd'hui", special: "Heures spéciales", soldOut: "Épuisé en ce moment", soldOutNone: "Tout est disponible",
      soldOutCount: "{count, plural, one {# article} other {# articles}}", draft: "Modifications du menu", draftNone: "Le menu est à jour", draftCount: "{count, plural, one {# non publiée} other {# non publiées}}", manage: "Gérer" },
    service: { title: "Service en cours", waiting: "En attente d’acceptation", preparing: "En préparation", ready: "Prêtes à récupérer", outForDelivery: "En livraison", missed: "Manquées aujourd’hui" },
    figures: "Chiffres du jour", loadFailed: "Impossible de charger les chiffres du jour. Ils reviendront avec la connexion.",
    needsYou: { more: "{count, plural, one {# autre au tableau} other {# autres au tableau}}", title: "À traiter maintenant", none: "Rien en attente. Les nouvelles commandes apparaissent ici et sur le tableau avec un son.", openBoard: "Ouvrir le tableau des commandes", waiting: "{count, plural, one {# commande en attente} other {# commandes en attente}}" },
    kpi: { orders: "Commandes", quiet: "Aucune commande aujourd'hui pour l'instant. Chaque heure s'affichera ici.", sales: "Ventes", acceptTime: "Délai moyen d'acceptation", acceptance: "Acceptées", refunds: "Remboursements", net: "Net pour vous", vsLastWeek: "vs {day} dernier", refundsLine: "Remboursements {amount} · {delta} vs {day} dernier", netHint: "Avant les frais de carte" },
    rating: { title: "Ce que pensent les clients", hint: "Étoiles des commandes terminées depuis un an", of: "sur 5, d’après {count, plural, one {# évaluation} other {# évaluations}}" },
    charts: {
      perHour: "Commandes par heure", perHourHint: "Aujourd'hui, heure du restaurant", ordersUnit: "commandes", lastWeek: "{day} dernier : {count}",
      channels: "Provenance des commandes", channelsHint: "Part des commandes d'aujourd'hui",
      acceptTimes: "Délai d'acceptation par commande", acceptTimesHint: "Objectif moins de 2 minutes", target: "Objectif {value}",
      topItems: "Articles populaires", topItemsHint: "Par quantité aujourd'hui", missed: "Manquées et refusées",
      missedNone: "Aucune commande manquée aujourd'hui.", reason: { MISSED: "Manquée", REJECTED: "Refusée" },
    },
  },
  auth,
  menu,
  hours,
  settings,
  team,
  onboarding,
  checkout,
  payments,
  pos,
  agent,
  board,
  notify, refund, driver, couriers,
  track,
  admin,
  tools,
  incidents,
  books,
  connect,
  safety,
  passkeys,
  access,
  areas,
  waitlist,
  waitlistConsole,
  shop,
  group, growth, growthConsole,
  landing, legal,
  account, cards, staffConsole,
  inbox,
  systemFleet,
  assistantOps,
  referralFunnel,
  staffSession,
  frame, feed, find, store, dish, bag, pay, tracking, receipt, help, helpChat, signin, verify, signup,
  gate, missing, profile, places, wallet, lang, security, alerts, history, credit, groupOrder, chatOrder, plainPages,
} as const satisfies CatalogShape<Catalog>;
