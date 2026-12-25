// La fin d’une session de la console du personnel (specs/09 §1) : l’avis quelques minutes avant, et la ligne sur la page de connexion après. Traduction automatique, à réviser.
export const staffSession = {
  idle: { title: "Vous serez bientôt déconnecté.", body: "La console n’a pas été utilisée depuis un moment. Par sécurité, elle vous déconnecte dans {count, plural, one {# minute} other {# minutes}}." },
  limit: { title: "Cette session est presque terminée.", body: "Une session de la console dure 8 heures. Celle-ci se termine dans {count, plural, one {# minute} other {# minutes}}. Terminez ce que vous faites, puis connectez-vous de nouveau." },
  over: { title: "Cette session est terminée.", body: "Connectez-vous de nouveau pour continuer. Ce que vous avez saisi sur cette page sans l’enregistrer est perdu." },
  stay: "Rester connecté", signIn: "Se connecter de nouveau",
  stayFailed: "La demande n’a pas atteint le serveur", stayFailedBody: "Vous pourriez quand même être déconnecté à la fin du délai. Vérifiez votre connexion et réessayez.",
  ended: { title: "Vous avez été déconnecté.", body: "Votre session a pris fin. Connectez-vous de nouveau pour continuer." },
} as const;
