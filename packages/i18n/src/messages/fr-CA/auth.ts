// fr-CA (machine-drafted, flagged for review).
export const auth = {
  signUp: { title: "Inscrivez votre restaurant sur DJL Order", lead: "0 % de commission sur les commandes. Nous vous enverrons un code par courriel, sans mot de passe.", firstName: "Prénom", lastName: "Nom", continue: "Continuer", newHere: "Nouveau sur DJL Order?", cta: "Configurer votre restaurant", signIn: "Se connecter", haveAccount: "Déjà sur DJL Order?" },
  title: "Connexion à DJL Order",
  lead: "Tableau de bord du restaurant. Nous vous envoyons un code à 6 chiffres par courriel, sans mot de passe.",
  email: { label: "Courriel professionnel", hint: "Utilisez le courriel de l'inscription du restaurant.", submit: "M'envoyer un code" },
  code: {
    label: "Code à 6 chiffres",
    hint: "Envoyé à {email}. Il expire dans 10 minutes.",
    submit: "Se connecter",
    resend: "Envoyer un nouveau code",
    changeEmail: "Utiliser un autre courriel",
  },
  errors: {
    invalidEmail: "Entrez un courriel comme nom@restaurant.ca.",
    wrongCode: "Ce code n'est pas valide. Vérifiez le dernier courriel et réessayez.",
    expired: "Ce code a expiré. Demandez-en un nouveau.",
    rateLimited: "Trop de codes demandés. Attendez 15 minutes, puis réessayez.",
    generic: "Connexion impossible. Réessayez.",
  },
  devMailbox: "Développement local : les codes arrivent dans Mailpit (127.0.0.1:18025).",
  signedOut: "Vous êtes déconnecté.",
  noStores: { title: "Aucun restaurant", body: "Votre compte n'est lié à aucun restaurant. Demandez une invitation au propriétaire ou créez votre restaurant." },
  codeEmail: { subject: "Votre code de connexion DJL Order", body: "Votre code de connexion DJL Order est {code}. Il expire dans 10 minutes. Si vous ne l'avez pas demandé, ignorez ce courriel." },
  phoneCode: { sms: "DJL Order : {code} est le code pour confirmer le téléphone de votre restaurant. Il expire dans 10 minutes. Nous ne le demandons jamais par téléphone.", alerts: "DJL Order : {code} est le code pour recevoir par texto les alertes de commande de {store}. Si vous ne l’attendiez pas, ignorez-le et vous n’en recevrez pas." },
} as const;
