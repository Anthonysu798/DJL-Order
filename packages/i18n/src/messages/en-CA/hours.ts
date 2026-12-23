// Hours & holidays (specs/08 §7, specs/02 §3).
export const hours = {
  title: "Hours",
  weekly: "Weekly hours", weeklyHint: "Customers and AI assistants only see you as open during these hours.",
  special: "Special hours", specialHint: "Holidays and one-off changes. These replace the weekly hours for that date.",
  weekday: { 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday", 7: "Sunday" },
  closed: "Closed", open: "Open", opens: "Opens", closes: "Closes", nextDay: "next day", nextDayNote: "(next day)", openOn: "Open on {day}", opensOn: "{day} opening time", closesOn: "{day} closing time",
  addShift: "Add hours", removeShift: "Remove {from}–{to}", copyToAll: "Copy to every day", copyToWeekdays: "Copy to Mon–Fri",
  service: { ALL: "Pickup & delivery", PICKUP: "Pickup only", DELIVERY: "Delivery only" },
  addSpecial: "Add special hours", date: "Date", note: "Note (optional)", closedAllDay: "Closed all day", removeSpecial: "Remove {date}",
  noSpecial: "No special hours. Add holidays here so customers aren't disappointed.",
  save: "Save hours", saved: "Hours saved", unsaved: "Unsaved changes", discard: "Undo changes",
  status: { openNow: "Open now · closes {time}", closedNow: "Closed now · opens {time}", closedNoNext: "Closed, no upcoming hours" },
  errors: {
    needOne: "Add at least one opening window.", overlap: "{day}: two windows overlap.", sameTimes: "{day}: opening and closing can't be the same.",
    specialTimes: "Special hours need an opening and closing time, or mark the day closed.", duplicateDate: "{date} is listed twice.",
    conflict: "Someone else changed the hours. We loaded the latest. Please check and save again.",
  },
  stat: "Statutory holidays: Canada Day, Labour Day, Thanksgiving and others. Set special hours ahead so orders don't arrive while you're closed.",
} as const;
