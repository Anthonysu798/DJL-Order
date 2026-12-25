// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: the sign-in gate, expired session and too-many-tries pages. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { gate as source } from "../en-CA/gate.ts";

export const gate = {
  title: "Connectez-vous pour continuer",
  lead: "Cette page fait partie de votre compte. Connectez-vous et nous vous y ramenons directement.",
  opening: "La page que vous ouvriez",
  page: {
    account: "Votre compte", orders: "Vos commandes", order: "Votre commande", addresses: "Vos adresses", credits: "Vos crédits",
    invite: "Inviter un ami", cards: "Modes de paiement", checkout: "Votre paiement",
  },
  signIn: "Se connecter",
  browse: "Parcourir sans compte",
  place: "Canada · Prix en CAD",
  ref: "Réf. {code}",
  tooMany: {
    title: "Trop de demandes",
    lead: "Attendez un moment, puis réessayez. Tout va bien avec votre compte et votre commande.",
    wait: "Vous pourrez réessayer dans",
    ready: "Vous pouvez réessayer maintenant",
    waitLabel: "Vous pourrez réessayer dans {seconds, plural, one {# seconde} other {# secondes}}",
    retryIn: "Réessayer dans {time}",
    retry: "Réessayer",
    home: "Aller à l'accueil",
  },
} as const satisfies CatalogShape<typeof source>;
