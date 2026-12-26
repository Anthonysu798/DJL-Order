// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: sign up. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { signup as source } from "../en-CA/signup.ts";

export const signup = {
  title: "Créer votre compte",
  lastStep: "Dernière étape",
  heading: "Terminez votre compte",
  lead: "Ajoutez votre nom, pour que le restaurant sache à qui est la commande.",
  emailKind: "Courriel",
  verified: "Vérifié",
  firstName: "Prénom",
  lastName: "Nom",
  label: { title: "Le restaurant verra", empty: "Votre nom", kind: "Étiquette de commande" },
  offers: { title: "Envoyez-moi les offres de DJL Order par courriel", note: "Facultatif. Vous pouvez vous désabonner en tout temps." },
  submit: "Créer le compte",
  creating: "Création de votre compte",
  agree: "En créant un compte, vous acceptez les {terms} et la {privacy}.",
  offersUnsaved: "Vous êtes connecté. Nous n'avons pas pu enregistrer votre choix pour les offres : vous pouvez les activer dans votre compte.",
  continue: "Continuer",
  errors: {
    first: "Entrez votre prénom.",
    last: "Entrez votre nom.",
    name: "Vérifiez votre nom et réessayez.",
    generic: "Nous n'avons pas pu créer votre compte. Réessayez.",
  },
} satisfies CatalogShape<typeof source>;
