// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: sign in. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { signin as source } from "../en-CA/signin.ts";

export const signin = {
  title: "Se connecter",
  heading: "Connectez-vous ou créez un compte",
  lead: "Aucun mot de passe à retenir. Nous vous envoyons un code à 6 chiffres par courriel.",
  email: "Courriel",
  emailExample: "nom@exemple.com",
  emailHint: "Si vous avez déjà commandé, utilisez le courriel où arrivent vos reçus.",
  looksRight: "Semble correct",
  submit: "Envoyez-moi un code",
  sending: "Envoi du code",
  browse: "Parcourir sans compte",
  agree: "En continuant, vous acceptez les {terms} et la {privacy}.",
  terms: "Conditions",
  privacyPolicy: "Politique de confidentialité",
  newTab: "s'ouvre dans un nouvel onglet",
  offline: "Vous êtes hors ligne. Connectez-vous à Internet pour recevoir un code.",
  errors: {
    empty: "Entrez votre adresse courriel.",
    format: "Entrez un courriel comme nom@exemple.com.",
    rateLimited: "Trop de demandes. {count, plural, one {Attendez # minute} other {Attendez # minutes}}, puis réessayez.",
    rateLimitedLater: "Trop de demandes. Réessayez plus tard.",
    offline: "Pas de connexion. Vérifiez votre accès à Internet et réessayez.",
    generic: "Nous n'avons pas pu envoyer le code. Réessayez.",
  },
  page: {
    home: "Accueil de DJL Order",
    help: "Aide",
    pauseWall: "Mettre les photos en pause",
    playWall: "Relancer les photos",
    note: "Plats à emporter et livraison des restaurants près de chez vous",
    feeNote: "de frais fixes par commande",
    commissionNote: "de commission sur les commandes des restaurants",
    claim: "{fee} de frais fixes par commande · {commission} de commission sur les commandes des restaurants",
    place: "Canada · Prix en dollars canadiens",
    privacy: "Confidentialité",
  },
} satisfies CatalogShape<typeof source>;
