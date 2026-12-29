// fr-CA: machine-drafted, pending professional review (07 §8).
// /account/connect (06 §11): somebody lets ChatGPT or Claude use their account.
export const connect = {
  title: "Connecter ChatGPT ou Claude",
  lead: "Permettez à votre assistant d’utiliser ce compte DJL Order.",
  over: "Cette tentative de connexion est terminée. Recommencez dans votre assistant.",
  as: "Vous êtes connecté avec {email}.",
  may: "Ce qu’il peut faire",
  can: { carts: "Remplir des paniers et préparer des commandes pour vous", orders: "Voir vos commandes et leur état", addresses: "Utiliser vos adresses enregistrées, sans voir la rue" },
  never: "Il ne peut pas modifier votre compte, et chaque paiement demande encore votre confirmation. Vous pouvez le déconnecter dans l’assistant en tout temps.",
  action: "Connecter",
  stranger: "Continuez seulement si vous avez lancé ceci vous-même dans votre assistant. La page suivante nomme l’application qui demande l’accès : acceptez seulement si c’est ChatGPT ou Claude. Si quelqu’un vous a envoyé ce lien, fermez la page.",
  again: "Pour votre sécurité, connectez-vous une nouvelle fois avant de relier un assistant.",
  againAction: "Se connecter de nouveau",
  failed: "Cela n’a pas fonctionné. Réessayez dans un moment.",
} as const;
