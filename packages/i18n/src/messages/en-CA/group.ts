// Group orders (03 CART-015): the organizer's part of the cart page, the page behind the link, and the chat tool.
export const group = {
  host: {
    title: "Order together", lead: "Share a link. Friends add their own dishes to this cart, and you pay for the whole order.", start: "Order together",
    formTitle: "Order together", formLead: "Friends open your link, type a first name and choose. No account needed.", settingsTitle: "Group settings",
    name: "Your first name", nameHint: "Your friends see it.", limit: "Limit per person", limitHint: "Food before tax. Leave it empty for no limit.", limitInvalid: "Enter an amount from $1 to $500, or leave it empty.",
    time: "Time to choose", minutes: "{count, plural, one {# minute} other {# minutes}}", hours: "{count, plural, one {# hour} other {# hours}}", keepTime: "Leave as it is",
    create: "Get the link", save: "Save", close: "Close", link: "Link for your friends", copy: "Copy link", copied: "Link copied", copyFailed: "Copying didn't work. Select the link and copy it.", share: "Share", qr: "QR code with the link",
    linkGone: "We only show the link once. If you don't have it any more, make a new one.", newLink: "Make a new link",
    until: "Friends can choose until {time}", closed: "Choosing is over. You can check out now.", limitIs: "Up to {amount} per person", settings: "Settings", stop: "Stop choosing", again: "Give 30 more minutes",
    people: "Friends", nobody: "Nobody has joined yet.", choosing: "Still choosing", done: "Done", dishes: "{count, plural, =0 {No dishes yet} one {# dish} other {# dishes}}", soldOut: "Something sold out",
    remove: "Remove", removeName: "Remove {name}", removeTitle: "Remove {name}?", removeBody: "Their dishes leave the cart. They can join again with the link until you make a new one.", keep: "Keep them",
    resetTitle: "Make a new link?", resetBody: "The old link stops working. Friends you don't keep leave, and so do their dishes.", resetWho: "Who stays", resetNo: "Keep the old link",
    you: "You", dishesOf: "{name}'s dishes", waiting: "{count, plural, one {# friend is still choosing.} other {# friends are still choosing.}}",
  },
  friend: {
    metaTitle: "Group order", invite: "{organizer} invites you to order", from: "From {store}. {organizer} pays for the whole order.", name: "Your first name", nameHint: "The others see it, and it goes on your bag.", join: "Join",
    until: "Choose until {time}", limit: "Up to {amount} of food per person, before tax", limitLeft: "Your dishes: {amount} of {limit}", yours: "Your dishes", yoursTotal: "Your dishes, before tax", none: "You haven't chosen anything yet.", choose: "Pick something from the menu below.",
    everyone: "Everyone", organizer: "Organizer", you: "You", nothing: "Nothing yet", done: "Done", choosing: "Choosing", imDone: "I'm done choosing", imDoneHint: "This tells {organizer} you're ready. You can still change your dishes.",
    menu: "Menu", added: "{name} added to your dishes", loading: "Opening the group order…",
    closedTitle: "Choosing is over", closedBody: "{organizer} is finishing the order. Your dishes are in it.", payingTitle: "{organizer} is paying", payingBody: "Dishes can't change now. This page updates by itself.",
    orderedTitle: "Ordered", orderedReady: "Ready around {time}", orderedWait: "Waiting for the restaurant to accept.", notOrderedTitle: "Not ordered", notOrderedBody: "This order didn't go through. Ask {organizer} what happened.",
    invalidTitle: "This link doesn't work", invalidBody: "The group order may be closed, or there is a newer link. Ask the person who sent it.", browse: "Find restaurants", errorTitle: "This didn't load", errorBody: "Check your connection and try again.", menuFailed: "The menu didn't load.", stale: "Not up to date. Trying again…",
  },
  errors: {
    name: "Use a first name, without links or phone numbers.", taken: "Somebody here already uses that name. Add an initial.", full: "This group is full.", limit: "That's over the limit per person.", max: "The whole order is at the restaurant's maximum.", closed: "Choosing just ended. Nothing was changed.",
    soldOut: "That just sold out. Pick something else.", paused: "This restaurant isn't taking orders right now.", rate: "Too many tries. Wait a moment, then try again.", offline: "You're offline. Reconnect and try again.", generic: "That didn't work. Try again.",
  },
  chat: {
    started: "Give the user join_url to send to friends. Friends choose on that page and appear in get_cart under for_person. When everyone is done, continue with quote_order.",
    running: "This cart already has a group order; its link was given when it started. If the user lost it, call again with new_link: true; the old link then stops working. Use get_cart to see what friends added, then quote_order.",
  },
} as const;
