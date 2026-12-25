// Liste d'attente (EC-003, LCAP), fr-CA (ébauche automatique).
export const waitlist = {
  submit: "M'écrire à l'ouverture", city: "Ville", email: "Courriel", doneTitle: "Vous êtes sur la liste", lookElsewhere: "Chercher ailleurs",
  customer: {
    title: "DJL Order dans votre ville", lead: "Dites-nous où vous êtes. Plus il y a de demandes, plus vite nous arrivons.", done: "Nous vous écrirons une seule fois, à l'ouverture de DJL Order à {place}.",
    promise: "DJL Order vous enverra un seul courriel, à son ouverture dans votre ville. Ensuite, nous effaçons votre adresse. Aucune autre publicité.",
  },
  restaurant: {
    title: "Les inscriptions de restaurants sont en pause", lead: "Nous n'acceptons pas de nouveaux restaurants pour l'instant. Laissez votre courriel et nous vous écrirons à la reprise.", done: "Nous vous écrirons une seule fois, quand les restaurants à {place} pourront s'inscrire.",
    promise: "DJL Order vous enverra un seul courriel, quand les restaurants de votre ville pourront s'inscrire. Ensuite, nous effaçons votre adresse. Aucune autre publicité.",
  },
  leave: {
    link: "Vous avez changé d'idée? Retirez votre courriel de la liste", title: "Quitter la liste d'attente", lead: "Entrez le courriel que vous nous avez donné. Nous l'effaçons de toutes les listes d'attente et n'envoyons rien.",
    submit: "Me retirer", doneTitle: "Vous n'êtes plus sur la liste", done: "Si ce courriel était en attente, nous l'avons effacé. Vous ne recevrez pas le message. Vous pouvez vous réinscrire quand vous voulez.",
    busy: "Beaucoup de demandes en ce moment. Réessayez un peu plus tard.",
  },
  problem: { email: "Entrez un courriel comme nom@exemple.ca.", city: "Entrez seulement le nom de votre ville.", province: "Choisissez votre province.", busy: "Beaucoup de gens s'inscrivent. Réessayez dans une minute.", failed: "Cela n'a pas fonctionné. Réessayez." },
} as const;

/** Staff console only: customers never download it. */
export const waitlistConsole = {
  search: "Rechercher un lieu", done: "Les courriels sont en route", gone: "Plus personne n'attend là-bas. Rechargez la page pour voir la liste à jour.",
  figures: { customers: "Clients en attente", restaurants: "Restaurants en attente", places: "Lieux demandés", ready: "Lieux à aviser maintenant" },
  title: "Liste d'attente", CUSTOMER: "Clients", RESTAURANT: "Restaurants", waiting: "{quantity} en attente", since: "Depuis le {date}", live: "{quantity, plural, one {# restaurant en ligne} other {# restaurants en ligne}}",
  noStores: "Aucun restaurant en ligne là-bas", signUpOff: "Les inscriptions y sont désactivées", tell: "Annoncer l'ouverture", confirmTitle: "Écrire aux gens de {place}?",
  effect: "{quantity, plural, one {# personne reçoit} other {# personnes reçoivent}} un courriel maintenant. Leur adresse est ensuite effacée et elles quittent la liste. C'est irréversible.",
  empty: "Personne n'attend", emptyBody: "Les gens qui cherchent là où DJL Order n'est pas encore peuvent laisser leur courriel.",
} as const;
