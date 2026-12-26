// fr-CA — MACHINE-DRAFTED, not yet reviewed. Customer site, new look: account settings: profile. Same keys as en-CA.
import type { CatalogShape } from "../../translate/index.ts";
import type { profile as source } from "../en-CA/profile.ts";

export const profile = {
  title: "Profil",
  frame: {
    title: "Paramètres du compte",
    nav: "Sections des paramètres",
    tab: { profile: "Profil", addresses: "Adresses", payment: "Paiement", language: "Langue", security: "Connexion et sécurité", notifications: "Notifications" },
  },
  lead: "Le nom et le courriel de ce compte. Votre courriel sert à vous connecter : nous envoyons un code à 6 chiffres, sans mot de passe.",
  name: { title: "Nom", label: "Nom de ce compte", none: "Pas encore de nom" },
  email: { title: "Courriel", none: "Aucun courriel pour ce compte" },
  fixed: "Votre nom et votre courriel ne peuvent pas encore être modifiés ici. Le courriel est en partie masqué pour que personne à côté de vous ne puisse le lire.",
  more: {
    title: "Aussi dans votre compte",
    orders: "Commandes", ordersHint: "Commandes passées et reçus.",
    credits: "Crédits", creditsHint: "De l’argent en moins sur votre prochaine commande.",
    invite: "Inviter un ami", inviteHint: "Votre lien et le fonctionnement des invitations.",
  },
  data: {
    lead: "Emportez une copie ou demandez-nous de supprimer le compte.",
    copyTitle: "Une copie de vos données",
    deleteTitle: "Supprimer votre compte",
    deleteHint: "Retire votre nom, vos coordonnées et vos adresses. Nous vous demandons d’abord de confirmer.",
    requestedTitle: "Suppression demandée",
  },
  session: { title: "Cet appareil", hint: "Vous restez connecté ici jusqu’à votre déconnexion." },
  loading: "Chargement de votre profil",
} as const satisfies CatalogShape<typeof source>;
