// La cloche de la console (specs/09 §17) : le nom de chaque type d’avis et les mots autour de la liste. Traduction automatique, à réviser.
export const inbox = {
  kind: {
    STORE_SUBMITTED: "Prêt pour l’examen", EXCEPTION_OPENED: "Nouveau problème", CASE_OPENED: "Nouveau dossier de soutien", CASE_REPLIED: "Le client a répondu",
    SWITCH_ON: "Commutateur activé", SWITCH_OFF: "Commutateur désactivé", STAFF_GRANTED: "Rôle attribué", STAFF_ROLE_CHANGED: "Rôle modifié", STAFF_REVOKED: "Rôle retiré",
    ROLE_YOURS: "Votre rôle", FEE_PROPOSED: "Changement de frais proposé",
  },
  store: "Un restaurant", decide: "En attente d’une décision", markOne: "Marquer comme lu : {title}", more: "Afficher les plus anciennes",
  failed: "Les notifications n’ont pas pu être chargées", failedBody: "Vérifiez votre connexion, puis réessayez.",
  unreadMany: "Notifications, plus de 99 non lues", many: "99+",
  emptyBody: "Les nouveaux problèmes, les dossiers de soutien, les restaurants à examiner et les changements de commutateurs, de frais et de personnel apparaissent ici. Ils sont conservés 30 jours.",
} as const;
