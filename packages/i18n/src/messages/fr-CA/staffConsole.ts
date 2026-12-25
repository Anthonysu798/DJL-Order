// Le cadre de la console du personnel et les pages ajoutées avec lui (specs/09 §1). Traduction automatique, à réviser.
export const staffConsole = {
  product: "Exploitation", search: "Rechercher", build: "Version {version}",
  menu: { open: "Ouvrir le menu", close: "Fermer le menu", title: "Menu" },
  group: { operate: "Exploiter", network: "Réseau", money: "Argent", control: "Contrôle", records: "Registres", account: "Compte" },
  nav: { overview: "Aperçu", referrals: "Parrainages et crédits" },
  account: { open: "Compte" },
  notices: {
    title: "Notifications", unreadCount: "{quantity, plural, one {Notifications, # non lue} other {Notifications, # non lues}}", all: "Toutes", unread: "Non lues", markAll: "Tout marquer comme lu",
    empty: "Rien n’attend", emptyUnread: "Vous avez tout lu", emptyBody: "Les problèmes ouverts, les dossiers sans réponse et les restaurants à examiner apparaissent ici.",
    end: "C’est tout", urgent: "Urgent", review: "Prêt pour l’examen", reply: "Attend une réponse",
  },
  problem: { body: "Cette page n’a pas pu être chargée. Rien n’a été modifié. Réessayez; si cela continue, prévenez l’ingénieur de garde.", code: "Code {code}" },
  missing: { title: "Rien à cette adresse", body: "Le lien est peut-être ancien, ou ce qu’il désigne ne vous est pas ouvert. Rien n’a été modifié.", home: "Retour à l’aperçu" },
  verify: { aside: "Chaque commande, restaurant et versement du réseau passe par cette console. C’est pourquoi elle demande deux preuves." },
  overview: {
    when: "{day} · mis à jour à {time}", openLive: "Ouvrir le tableau en direct",
    needs: {
      title: "À traiter par une personne", none: "Rien n’attend", noneBody: "Les problèmes en retard, les dossiers sans réponse et les restaurants à examiner apparaissent ici.", open: "Ouvrir",
      overdue: "{quantity, plural, one {# problème a dépassé son délai} other {# problèmes ont dépassé leur délai}}", overdueBody: "Les plus anciens viennent en premier sur la page des exceptions.",
      unwatched: "{quantity, plural, one {# restaurant a des commandes et personne devant l’écran} other {# restaurants ont des commandes et personne devant l’écran}}", unwatchedBody: "Appelez-les avant que leurs commandes expirent.",
      reply: "{quantity, plural, one {# dossier attend une réponse} other {# dossiers attendent une réponse}}", replyUrgent: "{quantity} marqués urgents", replyBody: "Le client a écrit en dernier, ou personne n’a encore répondu.",
      review: "{quantity, plural, one {# restaurant est prêt pour l’examen} other {# restaurants sont prêts pour l’examen}}", reviewBody: "Chacun a besoin de deux approbations avant d’ouvrir.",
      off: "{quantity, plural, one {# interrupteur est fermé} other {# interrupteurs sont fermés}}", offBody: "Les clients ne peuvent pas utiliser ce qui est fermé.",
    },
    figures: {
      under: "Commandes en cours", waiting: "En attente du restaurant", deliveries: "Livraisons en cours", problems: "Problèmes ouverts",
      late: "{quantity} en retard", stores: "{quantity, plural, one {dans # restaurant} other {dans # restaurants}}", waitingNote: "Pas encore acceptées", noCourier: "{quantity} sans livreur", onTime: "Aucune en retard", inTime: "Aucun hors délai",
    },
    stages: { title: "Commandes par étape", hint: "Toutes les commandes qui ne sont pas encore terminées.", none: "Aucune commande en cours." },
    network: { title: "Le réseau", live: "Restaurants ouverts", review: "En attente d’examen", busy: "Restaurants avec des commandes", watching: "Devant leur écran de commandes", of: "{part} sur {whole}" },
  },
} as const;
