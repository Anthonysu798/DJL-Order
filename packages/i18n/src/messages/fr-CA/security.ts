// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: security. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { security as source } from "../en-CA/security.ts";

export const security = {
  title: "Connexion et sécurité",
  lead: "DJL Order n'utilise pas de mot de passe. Vous ouvrez une session avec un code à 6 chiffres envoyé à votre courriel.",
  codes: {
    title: "Codes à usage unique",
    email: "Code par courriel",
    noEmail: "Envoyé au courriel avec lequel vous ouvrez une session",
    note: "Chaque code sert une seule fois et cesse de fonctionner après 10 minutes.",
  },
  device: {
    title: "Cet appareil",
    name: "Ce navigateur",
    tag: "Session ouverte",
    body: "Votre session est ouverte dans ce navigateur.",
    signOut: "Se déconnecter",
    failed: "Votre session est toujours ouverte. Vérifiez votre connexion et réessayez.",
  },
} as const satisfies CatalogShape<typeof source>;
