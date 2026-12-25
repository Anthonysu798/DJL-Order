// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the sign-in code step. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { verify as source } from "../en-CA/verify.ts";

export const verify = {
  title: "Entrez votre code",
  heading: "Entrez le code",
  back: "Retour",
  lead: "Nous avons envoyé un code à 6 chiffres à {email}.",
  change: "Modifier",
  codeLabel: "Code à 6 chiffres",
  checking: "Vérification du code",
  confirmed: "Code confirmé",
  wrong: "Ce code n'est pas le bon. Vérifiez le dernier courriel et réessayez.",
  triesLeft: "{count, plural, one {Il reste # essai.} other {Il reste # essais.}}",
  expired: "Ce code ne fonctionne plus : il a expiré ou a été essayé trop de fois. Demandez-en un nouveau.",
  noCode: "Pas encore de code?",
  resend: "Envoyer un nouveau code",
  resendIn: "dans {time}",
  resending: "Envoi d'un nouveau code",
  resent: "Nouveau code envoyé",
  tryAgain: "Réessayer",
  again: { title: "Obtenir un nouveau code", send: "Envoyez-moi un nouveau code" },
  errors: { generic: "Nous n'avons pas pu vérifier le code." },
} satisfies CatalogShape<typeof source>;
