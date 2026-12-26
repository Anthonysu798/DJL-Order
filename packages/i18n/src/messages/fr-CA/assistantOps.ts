// La partie planifiée de l'assistant des opérations (specs/09 §9), fr-CA (ébauche automatique).
export const assistantOps = {
  suggestion: {
    title: "Suggestion de l'assistant", note: "Rédigée par un modèle à partir de nos propres données, sans les coordonnées du client. Vérifiez-la avant d'agir.",
    written: "Rédigée {time}", stale: "L'élément a changé depuis la rédaction.",
    apply: "Appliquer", applyHint: "Ouvre l'étape pour que vous indiquiez votre raison. Rien n'est envoyé avant votre confirmation.", applied: "Cette étape a été exécutée.",
    dismiss: "Écarter", dismissed: "Suggestion écartée",
  },
  budget: {
    failed: "Le total du mois n’a pas pu être chargé. Rechargez la page pour réessayer.",
    title: "Utilisation ce mois-ci", used: "{used} jetons sur {budget}", share: "{percent} % utilisés",
    state: { OK: "Dans les limites", WARNED: "Plus de 80 %", STOPPED: "Allocation épuisée" },
    warned: "Chaque administrateur a reçu un courriel, une seule fois, à 80 %.",
    stopped: "Aucune nouvelle suggestion n'est rédigée avant la fin du mois. Les questions sur cette page fonctionnent toujours. Pour en permettre davantage, augmentez {name} pour l'API et le worker.",
    written: "{quantity, plural, one {# suggestion rédigée} other {# suggestions rédigées}}", dismissed: "{quantity, plural, one {# écartée} other {# écartées}}",
    hint: "Les questions posées ici et les suggestions sur les exceptions comptent ensemble. Les mois sont comptés en UTC.",
  },
  suggests: {
    title: "Suggestions sur les exceptions",
    body: "Toutes les 5 minutes, il lit les exceptions ouvertes et rédige une suggestion pour la personne qui s'en occupe. Il peut lire l'élément, sa commande sans le client, l'état du restaurant et nos propres chiffres pour chaque fournisseur.",
    cannot: "Il n'a rien qui écrit : il ne peut pas rembourser, annuler, répartir une livraison, écrire à qui que ce soit ni changer un interrupteur. Une personne appuie sur chaque bouton.",
    record: "Chaque suggestion est conservée dans le journal des exécutions avec ses jetons et si elle a été écartée.",
  },
  mail: {
    admin_assistant_budget: {
      subject: "DJL Order : l'assistant a utilisé {scope} % des jetons du mois",
      body: "L'assistant des opérations a utilisé {scope} % des jetons permis pour {key}. Les questions sur la page de l'assistant et les suggestions sur les exceptions comptent ensemble.\n\nÀ 100 %, il cesse de rédiger des suggestions jusqu'à la fin du mois. Les questions fonctionnent toujours.\n\nPour en permettre davantage, augmentez OPS_ASSISTANT_MONTHLY_TOKENS pour l'API et le worker. La page de l'assistant dans la console affiche le compte.",
    },
  },
} as const;
