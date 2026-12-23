// fr-CA (machine-drafted, flagged for review).
export const team = {
  title: "Équipe",
  members: "Membres", membersHint: "Personnes qui peuvent se connecter au tableau de bord de ce restaurant.", you: "Vous",
  role: { OWNER: "Propriétaire", MANAGER: "Gestionnaire", STAFF: "Employé" },
  roleHint: {
    OWNER: "Tout, y compris les versements, les ententes et le retrait de membres.",
    MANAGER: "Menu, heures, paramètres, remboursements jusqu'à 50 $, invitation d'employés.",
    STAFF: "Tableau des commandes, articles épuisés, mode occupé et courtes pauses.",
  },
  allStores: "Tous les restaurants", stores: "{count, plural, one {# restaurant} other {# restaurants}}", lastActive: "Actif {time}", neverActive: "Jamais connecté", pending: "Invitation envoyée · expire {time}",
  invite: { title: "Inviter quelqu'un", email: "Courriel professionnel", role: "Rôle", send: "Envoyer l'invitation", sent: "Invitation envoyée à {email}",
    hint: "Demandez-lui de se connecter à DJL Order avec ce courriel d'ici 72 heures; l'accès sera ajouté automatiquement. (Les courriels d'invitation arriveront dans une version ultérieure.)", ownerOnly: "Seuls les propriétaires peuvent inviter des gestionnaires et des propriétaires." },
  remove: { action: "Retirer", confirm: "Retirer {name}", body: "La personne perd immédiatement l'accès au tableau de bord. Les commandes traitées restent dans votre historique.",
    lastOwner: "Un restaurant doit avoir au moins un propriétaire. Nommez d'abord quelqu'un d'autre." },
  errors: { roleNotAllowed: "Votre rôle ne permet pas ce changement.", alreadyMember: "Cette personne fait déjà partie de l'équipe.", invalidEmail: "Entrez un courriel comme nom@restaurant.ca" },
  empty: "Vous êtes seul pour l'instant. Invitez vos employés pour qu'ils gèrent le tableau des commandes.",
} as const;
