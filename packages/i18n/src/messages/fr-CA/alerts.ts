// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: notifications. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { alerts as source } from "../en-CA/alerts.ts";

export const alerts = {
  title: "Notifications",
  lead: "Le suivi de commande ne concerne que votre commande. Les offres restent désactivées tant que vous ne les activez pas.",
  order: {
    title: "Suivi de commande",
    lead: "Quand le restaurant accepte votre commande, quand elle est prête et quand un livreur est en route.",
    auto: "Courriel ou message texte",
    autoBody: "Envoyés au courriel et au numéro de cellulaire donnés au moment de payer.",
    autoTag: "Automatique",
    device: "Alertes sur cet appareil",
    deviceBody: "Activées pour une commande à la fois, sur la page de cette commande.",
    receipts: "Les reçus sont toujours envoyés à votre courriel.",
  },
  offers: {
    title: "Offres et nouvelles",
    lead: "Désactivées tant que vous ne les activez pas. Vous pouvez les désactiver de nouveau ici en tout temps.",
    email: "Offres par courriel",
    emailBody: "Offres et nouvelles de DJL Order",
    saved: "Enregistré",
    failed: "Le changement n'a pas été enregistré. Réessayez.",
    offline: "Vous êtes hors ligne. Reconnectez-vous pour changer ce réglage.",
  },
} as const satisfies CatalogShape<typeof source>;
