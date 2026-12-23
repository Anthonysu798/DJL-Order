// fr-CA (machine-drafted, flagged for review).
export const hours = {
  title: "Heures",
  weekly: "Heures hebdomadaires", weeklyHint: "Les clients et les assistants IA vous voient ouvert seulement pendant ces heures.",
  special: "Heures spéciales", specialHint: "Jours fériés et changements ponctuels. Elles remplacent les heures habituelles pour cette date.",
  weekday: { 1: "Lundi", 2: "Mardi", 3: "Mercredi", 4: "Jeudi", 5: "Vendredi", 6: "Samedi", 7: "Dimanche" },
  closed: "Fermé", open: "Ouvert", opens: "Ouverture", closes: "Fermeture", nextDay: "lendemain", nextDayNote: "(lendemain)", openOn: "Ouvert : {day}", opensOn: "Heure d'ouverture : {day}", closesOn: "Heure de fermeture : {day}",
  addShift: "Ajouter des heures", removeShift: "Retirer {from}–{to}", copyToAll: "Copier à tous les jours", copyToWeekdays: "Copier du lun. au ven.",
  service: { ALL: "Pour emporter et livraison", PICKUP: "Pour emporter seulement", DELIVERY: "Livraison seulement" },
  addSpecial: "Ajouter des heures spéciales", date: "Date", note: "Note (facultatif)", closedAllDay: "Fermé toute la journée", removeSpecial: "Retirer {date}",
  noSpecial: "Aucune heure spéciale. Ajoutez les jours fériés ici pour éviter de décevoir vos clients.",
  save: "Enregistrer les heures", saved: "Heures enregistrées", unsaved: "Modifications non enregistrées", discard: "Annuler les modifications",
  status: { openNow: "Ouvert · ferme à {time}", closedNow: "Fermé · ouvre à {time}", closedNoNext: "Fermé, aucune heure à venir" },
  errors: {
    needOne: "Ajoutez au moins une plage d'ouverture.", overlap: "{day} : deux plages se chevauchent.", sameTimes: "{day} : l'ouverture et la fermeture ne peuvent pas être identiques.",
    specialTimes: "Les heures spéciales doivent avoir une ouverture et une fermeture, ou indiquer « fermé ».", duplicateDate: "{date} apparaît deux fois.",
    conflict: "Quelqu'un d'autre a modifié les heures. La dernière version est chargée. Vérifiez et enregistrez à nouveau.",
  },
  stat: "Jours fériés : fête du Canada, fête du Travail, Action de grâce, etc. Prévoyez des heures spéciales pour ne pas recevoir de commandes pendant la fermeture.",
} as const;
