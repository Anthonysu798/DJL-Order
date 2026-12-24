// Food-safety stops and permits (specs/09 §2, 05 §5, EC-243–245): the restaurant's red button and its papers, and our staff's side.
export const safety = {
  stop: {
    button: "Stop for food safety", title: "Stop all orders for food safety?",
    body: "New orders stop at once. Orders you haven't accepted are canceled and nobody is charged. Only DJL Order can turn your store back on: we will call you.",
    since: "Since when could the food be affected?", range: { HOUR: "The last hour", DAY: "The last 24 hours", WEEK: "The last 7 days" },
    note: "What happened", noteHint: "At least 10 characters. Only DJL Order staff read this.", confirm: "Stop all orders", failed: "The store was not stopped. Try again. Still failing? Pause the store and call DJL Order support.", reachUs: "How to reach us", holdBack: "Don't hand this order over. Orders are stopped here.",
    stopped: "{store} is stopped for food safety since {time}. Don't serve the food in question. DJL Order will call you and turn the store back on.",
  },
  /** On every dashboard page while the store looks open but gets no orders (EC-242, EC-245). */
  off: { title: "{store} is not getting any orders.", FOOD_PERMIT: "We don't have a valid food licence for it.", AREA_CLOSED: "DJL Order is closed in your area right now.", send: "Send your licence" },
  permit: {
    title: "Licence and insurance", body: "DJL Order checks these before you can sell. We email you 30 days and 7 days before one runs out, and on its last day.",
    kind: { FOOD_PREMISES: "Food licence", DRIVER_INSURANCE: "Insurance for your drivers" },
    why: { FOOD_PREMISES: "Without a valid one, no new orders come in.", DRIVER_INSURANCE: "Without it, delivery by your own drivers isn't offered. Pickup still works." },
    until: "Valid until {date}", ended: "Ran out on {date}", missing: "Not sent yet", waiting: "We're checking it", newer: "We're checking the new one", refused: "We couldn't accept it: {note}",
    send: "Send it", renew: "Send a new one", ownerOnly: "Only the owner can send these.", loadFailed: "We couldn't load your permits.",
    formTitle: { FOOD_PREMISES: "Your food licence", DRIVER_INSURANCE: "Your drivers' insurance" },
    number: "Number on the document", issuer: "Who issued it", issuerHint: "For example City of Toronto, or your insurance company.", expires: "Last valid day", submit: "Send for checking", sent: "Sent. We'll check it and email you if something is wrong.",
    errors: { past: "This one has already run out.", waiting: "We're still checking the last one you sent.", unsafe: "Use plain words and numbers, without links.", invalid: "Check the number, the issuer and the date." },
  },
  staff: {
    title: "Food-safety stops", body: "The store sells again when every stop is closed. Each one needs an outcome for every order, and two people.", another: "Start another stop",
    startTitle: "Start a food-safety stop?", startEffect: "New orders stop, orders nobody accepted are canceled without a charge, and the owner gets an urgent email.",
    by: { RESTAURANT: "Started by the restaurant", STAFF: "Started by DJL Order" }, since: "Orders since {time}", progress: "{reviewed} of {affected} orders looked at",
    orders: "Orders that may be affected", ordersHint: "Call these customers. Open an order to see how to reach them.", none: "No orders in this time.", more: "Show more", loadFailed: "The orders didn't load.",
    reported: "Reported a problem", outcome: "What happened with {code}", outcomes: { NONE: "Not looked at", CONTACTED: "Customer reached", NO_ANSWER: "No answer", NOT_AFFECTED: "Not affected" },
    clear: "It is safe again", clearTitle: "Is it safe to sell again?", clearEffect: "Write down how you know. A second person then has to close the stop.",
    cleared: "Cleared on {time}: {note}", needSecond: "You cleared it. A second person has to close it.", close: "Close the stop", closeTitle: "Close this stop?", closeEffect: "If it is the last one and every check still passes, the store goes live at once.",
    waiting: "Orders held back that need a decision", waitingHint: "Cancel and refund the order, or, if its food is safe, close its item in the exceptions list with a note: it then carries on when the stop is lifted.", toItems: "Go to the exceptions list",
    blocked: "The stop is over, but the store is still off. The owner got an email. Missing:", canReinstate: "No open stop, and every check passes. You can reinstate the store.",
    stillStopped: "No open stop. Fix what is missing, then reinstate the store.",
  },
  review: {
    title: "Licence and insurance", none: "Nothing sent yet.", issuer: "Issued by {issuer}", verify: "It checks out", reject: "Refuse", verifyTitle: "Is this document valid?", rejectTitle: "Refuse this document?",
    verifyEffect: "Look the number up at the issuer first. It counts at once and replaces the old one.", rejectEffect: "The owner gets your note by email and can send another one.",
  },
} as const;
