// Page de connexion du personnel (09 §1), fr-CA (ébauche automatique).
export const access = {
  search: "Rechercher une personne", didReset: "Connexion réinitialisée", figures: { staff: "Personnes ayant un rôle", passkey: "Avec une clé d'accès", bare: "Sans deuxième étape", locked: "Bloquées pour l'instant" },
  title: "Connexion du personnel", mine: "Vos clés d'accès", mineBoth: "Vous pouvez aussi utiliser votre application d'authentification.", minePasskeys: "Ajoutez-en une sur un deuxième appareil, pour qu'un portable perdu ne vous bloque pas.",
  staff: "Toutes les personnes ayant un rôle", staffHint: "Téléphone ou portable perdu? Vérifiez l'identité de vive voix ou en personne, puis réinitialisez la deuxième étape.",
  passkeys: "{quantity, plural, one {# clé d'accès} other {# clés d'accès}}", authenticator: "Application d'authentification", nothing: "Aucune deuxième étape", you: "vous", seen: "Dans la console : {when}", never: "Jamais dans la console", locked: "Bloqué jusqu'à {when}",
  reset: "Réinitialiser", resetOne: "Réinitialiser {name}", resetTitle: "Réinitialiser la connexion de {name}?", resetConfirm: "Réinitialiser la connexion",
  resetEffect: "Ses clés d'accès et son application cessent de fonctionner et la personne est déconnectée partout. Elle se reconnecte par courriel et en configure une nouvelle. Tous les admins reçoivent un courriel. Écrivez comment vous avez vérifié son identité.",
  ownRole: "Vous ne pouvez pas changer votre propre rôle", did: { give: "Rôle accordé", change: "Rôle modifié", remove: "Rôle retiré" },
  role: {
    label: "Rôle", current: "actuel",
    SUPPORT: "Répond aux dossiers de soutien et aux signalements des clients. Peut annuler une commande et faire de petits remboursements.",
    OPS: "Tout ce que fait le Soutien, avec des remboursements plus élevés, plus les restaurants, les lieux et la liste d'attente. Peut désactiver les commutateurs, pas les activer.",
    FINANCE: "Propose les changements de frais et règle les problèmes de paiement et les remboursements. Aucun dossier de soutien, aucune coordonnée de client.",
    ADMIN: "Tout, y compris approuver les frais, activer les commutateurs, les demandes de confidentialité, le journal d'audit et les rôles du personnel.",
  },
  give: {
    button: "Accorder un rôle", title: "Accorder un rôle du personnel", email: "Son courriel", emailHint: "La personne se connecte à la console avec cette adresse.", emailWrong: "Entrez une adresse courriel complète.", confirm: "Accorder le rôle",
    effect: "La personne se connecte avec cette adresse et configure une deuxième étape avant que le rôle fonctionne. Si l'adresse n'a pas encore de compte, il est créé. Tous les admins reçoivent un courriel.",
  },
  change: { button: "Changer le rôle", one: "Changer le rôle de {name}", title: "Changer le rôle de {name}?", confirm: "Changer le rôle", effect: "Le nouveau rôle s'applique dès son prochain clic. Tous les admins reçoivent un courriel." },
  remove: {
    button: "Retirer", one: "Retirer le rôle de {name}", title: "Retirer le rôle de {name}?", confirm: "Retirer le rôle",
    effect: "Son rôle est retiré, la personne est déconnectée partout, et ses clés d'accès du personnel et son application d'authentification sont supprimées. On peut lui accorder un rôle de nouveau plus tard. Tous les admins reçoivent un courriel.",
  },
  errors: {
    OWN_ROLE: "Vous ne pouvez pas changer votre propre rôle. Un autre admin doit le faire.", LAST_ADMIN: "C'est le seul admin. Nommez d'abord un autre admin.", ALREADY_STAFF: "Cette personne a déjà un rôle. Changez-le plutôt dans la liste.",
    ACCOUNT_NOT_ACTIVE: "Ce compte est bloqué ou en cours de suppression : on ne peut pas lui accorder de rôle.", gone: "Cette personne n'a plus de rôle du personnel. Rechargez la page pour voir la liste à jour.", email: "Cette adresse courriel n'a pas été acceptée. Vérifiez-la et réessayez.",
  },
} as const;
