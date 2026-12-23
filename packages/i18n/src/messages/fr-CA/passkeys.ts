// Clés d'accès (SEC-014, SEC-015), fr-CA (ébauche automatique).
export const passkeys = {
  title: "Votre connexion", body: "Une clé d'accès vous connecte avec votre visage, votre empreinte ou le NIP de l'appareil. Aucun code à attendre, et elle ne fonctionne que sur DJL Order.",
  signIn: "Se connecter avec une clé d'accès", use: "Utiliser ma clé d'accès", orCode: "Ou tapez un code de votre application d'authentification.", none: "Aucune clé d'accès pour l'instant.", loadFailed: "Impossible de charger vos clés d'accès.",
  add: "Ajouter une clé d'accès", addTitle: "Ajouter une clé d'accès", addBody: "Votre appareil vous demandera votre visage, votre empreinte ou votre NIP. N'en ajoutez une que sur un appareil qui vous appartient.", create: "Créer une clé d'accès",
  name: "Nom", nameHint: "Pour distinguer vos appareils.", used: "Dernière utilisation : {date}", added: "Ajoutée : {date}",
  remove: "Retirer", removeOne: "Retirer {name}", removeTitle: "Retirer {name}?", removeBody: "Elle cesse de fonctionner ici immédiatement. Vous pouvez aussi la supprimer des mots de passe de votre appareil.",
  again: "Pour ajouter une clé d'accès, reconnectez-vous d'abord.",
  problem: {
    none: "Aucune clé d'accès n'a été utilisée. Si vous n'en avez pas, connectez-vous par courriel et ajoutez-la dans les Paramètres.", canceled: "Rien n'a changé. Réessayez quand vous serez prêt.", exists: "Cet appareil a déjà une clé d'accès pour DJL Order.",
    refused: "Cette clé d'accès n'a pas fonctionné. Réessayez ou connectez-vous autrement.", limit: "Vous avez 10 clés d'accès. Retirez-en une d'abord.", last: "C'est votre seule deuxième étape. Ajoutez-en une autre d'abord.", failed: "Cela n'a pas fonctionné. Réessayez.",
  },
} as const;
