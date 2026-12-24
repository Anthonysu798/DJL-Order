// Food-safety stops and permits (specs/09 §2, 05 §5, EC-243–245): the restaurant's red button and its papers, and our staff's side.
export const safety = {
  stop: {
    button: "Arrêt pour salubrité", title: "Arrêter toutes les commandes pour salubrité?",
    body: "Les nouvelles commandes s'arrêtent tout de suite. Celles que vous n'avez pas acceptées sont annulées et personne n'est facturé. Seule l'équipe DJL Order peut rouvrir votre restaurant : nous vous appellerons.",
    since: "Depuis quand la nourriture peut-elle être touchée?", range: { HOUR: "La dernière heure", DAY: "Les dernières 24 heures", WEEK: "Les 7 derniers jours" },
    note: "Ce qui s'est passé", noteHint: "Au moins 10 caractères. Seul le personnel de DJL Order le lit.", confirm: "Arrêter les commandes", failed: "Le restaurant n'a pas été arrêté. Réessayez. Ça ne marche toujours pas? Mettez le restaurant en pause et appelez le soutien DJL Order.", reachUs: "Comment nous joindre", holdBack: "Ne remettez pas cette commande. Les commandes sont arrêtées ici.",
    stopped: "{store} est arrêté pour salubrité depuis {time}. Ne servez pas la nourriture en cause. DJL Order vous appellera et rouvrira le restaurant.",
  },
  /** On every dashboard page while the store looks open but gets no orders (EC-242, EC-245). */
  off: { title: "{store} ne reçoit aucune commande.", FOOD_PERMIT: "Nous n'avons pas de permis alimentaire valide pour ce restaurant.", AREA_CLOSED: "DJL Order est fermé dans votre région en ce moment.", send: "Envoyer votre permis" },
  permit: {
    title: "Permis et assurance", body: "DJL Order les vérifie avant que vous puissiez vendre. Nous vous écrivons 30 jours et 7 jours avant la fin, et le dernier jour.",
    kind: { FOOD_PREMISES: "Permis alimentaire", DRIVER_INSURANCE: "Assurance de vos livreurs" },
    why: { FOOD_PREMISES: "Sans permis valide, aucune nouvelle commande n'arrive.", DRIVER_INSURANCE: "Sans elle, la livraison par vos propres livreurs n'est pas offerte. Le ramassage continue." },
    until: "Valide jusqu'au {date}", ended: "Expiré le {date}", missing: "Pas encore envoyé", waiting: "Nous le vérifions", newer: "Nous vérifions le nouveau", refused: "Nous n'avons pas pu l'accepter : {note}",
    send: "L'envoyer", renew: "Envoyer un nouveau", ownerOnly: "Seul le propriétaire peut envoyer ces documents.", loadFailed: "Impossible de charger vos permis.",
    formTitle: { FOOD_PREMISES: "Votre permis alimentaire", DRIVER_INSURANCE: "L'assurance de vos livreurs" },
    number: "Numéro du document", issuer: "Émis par", issuerHint: "Par exemple la Ville de Toronto, ou votre assureur.", expires: "Dernier jour valide", submit: "Envoyer pour vérification", sent: "Envoyé. Nous le vérifierons et vous écrirons en cas de problème.",
    errors: { past: "Ce document est déjà expiré.", waiting: "Nous vérifions encore le dernier que vous avez envoyé.", unsafe: "Utilisez des mots et des chiffres simples, sans liens.", invalid: "Vérifiez le numéro, l'émetteur et la date." },
  },
  staff: {
    title: "Arrêts pour salubrité", body: "Le restaurant vend de nouveau quand chaque arrêt est fermé. Chacun exige un résultat pour chaque commande, et deux personnes.", another: "Commencer un autre arrêt",
    startTitle: "Commencer un arrêt pour salubrité?", startEffect: "Les nouvelles commandes s'arrêtent, celles que personne n'a acceptées sont annulées sans frais, et le propriétaire reçoit un courriel urgent.",
    by: { RESTAURANT: "Commencé par le restaurant", STAFF: "Commencé par DJL Order" }, since: "Commandes depuis {time}", progress: "{reviewed} commandes vérifiées sur {affected}",
    orders: "Commandes peut-être touchées", ordersHint: "Appelez ces clients. Ouvrez une commande pour voir comment les joindre.", none: "Aucune commande pendant cette période.", more: "En voir plus", loadFailed: "Les commandes n'ont pas pu être chargées.",
    reported: "A signalé un problème", outcome: "Résultat pour {code}", outcomes: { NONE: "Pas encore vérifiée", CONTACTED: "Client joint", NO_ANSWER: "Pas de réponse", NOT_AFFECTED: "Pas touchée" },
    clear: "C'est de nouveau sûr", clearTitle: "Peut-on vendre de nouveau sans risque?", clearEffect: "Écrivez comment vous le savez. Une deuxième personne doit ensuite fermer l'arrêt.",
    cleared: "Confirmé le {time} : {note}", needSecond: "Vous l'avez confirmé. Une deuxième personne doit le fermer.", close: "Fermer l'arrêt", closeTitle: "Fermer cet arrêt?", closeEffect: "Si c'est le dernier et que toutes les vérifications passent, le restaurant est en ligne tout de suite.",
    waiting: "Commandes retenues qui attendent une décision", waitingHint: "Annulez et remboursez la commande ou, si sa nourriture est sûre, fermez son élément dans la liste des exceptions avec une note : elle continue quand l'arrêt est levé.", toItems: "Aller à la liste des exceptions",
    blocked: "L'arrêt est terminé, mais le restaurant est toujours fermé. Le propriétaire a reçu un courriel. Il manque :", canReinstate: "Aucun arrêt ouvert, et toutes les vérifications passent. Vous pouvez rétablir le restaurant.",
    stillStopped: "Aucun arrêt ouvert. Corrigez ce qui manque, puis rétablissez le restaurant.",
  },
  review: {
    title: "Permis et assurance", none: "Rien n'a encore été envoyé.", issuer: "Émis par {issuer}", verify: "Il est valide", reject: "Refuser", verifyTitle: "Ce document est-il valide?", rejectTitle: "Refuser ce document?",
    verifyEffect: "Vérifiez d'abord le numéro auprès de l'émetteur. Il compte tout de suite et remplace l'ancien.", rejectEffect: "Le propriétaire reçoit votre note par courriel et peut en envoyer un autre.",
  },
} as const;
