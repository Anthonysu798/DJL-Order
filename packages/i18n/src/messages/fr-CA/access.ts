// Page de connexion du personnel (09 §1), fr-CA (ébauche automatique).
export const access = {
  search: "Rechercher une personne", didReset: "Connexion réinitialisée", figures: { staff: "Personnes ayant un rôle", passkey: "Avec une clé d'accès", bare: "Sans deuxième étape", locked: "Bloquées pour l'instant" },
  title: "Connexion du personnel", mine: "Vos clés d'accès", mineBoth: "Vous pouvez aussi utiliser votre application d'authentification.", minePasskeys: "Ajoutez-en une sur un deuxième appareil, pour qu'un portable perdu ne vous bloque pas.",
  staff: "Toutes les personnes ayant un rôle", staffHint: "Téléphone ou portable perdu? Vérifiez l'identité de vive voix ou en personne, puis réinitialisez la deuxième étape.",
  passkeys: "{quantity, plural, one {# clé d'accès} other {# clés d'accès}}", authenticator: "Application d'authentification", nothing: "Aucune deuxième étape", you: "vous", seen: "Dans la console : {when}", never: "Jamais dans la console", locked: "Bloqué jusqu'à {when}",
  reset: "Réinitialiser", resetOne: "Réinitialiser {name}", resetTitle: "Réinitialiser la connexion de {name}?", resetConfirm: "Réinitialiser la connexion",
  resetEffect: "Ses clés d'accès et son application cessent de fonctionner et la personne est déconnectée partout. Elle se reconnecte par courriel et en configure une nouvelle. Tous les admins reçoivent un courriel. Écrivez comment vous avez vérifié son identité.",
} as const;
