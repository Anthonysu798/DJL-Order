// Waitlist (EC-003, CASL). The two `promise` lines are what people agree to: a change needs a new WAITLIST_TEXT_VERSION in core.
export const waitlist = {
  submit: "Email me when it opens", city: "City", email: "Email", doneTitle: "You're on the list", lookElsewhere: "Look somewhere else",
  customer: {
    title: "Get DJL Order in your city", lead: "Tell us where you are. The more people ask, the sooner we come.", done: "We'll email you once, when DJL Order opens in {place}.",
    promise: "DJL Order will send you one email, when it opens in your city. After that we erase your address. No other marketing.",
  },
  restaurant: {
    title: "Restaurant sign-ups are paused", lead: "We're not taking new restaurants right now. Leave your email and we'll write when we do.", done: "We'll email you once, when restaurants in {place} can sign up.",
    promise: "DJL Order will send you one email, when restaurants in your city can sign up. After that we erase your address. No other marketing.",
  },
  leave: {
    link: "Changed your mind? Take your email off the list", title: "Leave the waitlist", lead: "Enter the email you gave us. We erase it from every waitlist and send nothing.",
    submit: "Take me off", doneTitle: "You're off the list", done: "If that email was waiting, we've erased it. You won't get the email. You can join again any time.",
    busy: "A lot of people are doing this right now. Try again in a little while.",
  },
  problem: { email: "Enter an email like name@example.ca.", city: "Enter just the name of your city.", province: "Choose your province.", busy: "A lot of people are signing up. Try again in a minute.", failed: "That didn't work. Try again." },
} as const;

/** Staff console only: customers never download it. */
export const waitlistConsole = {
  search: "Search places", done: "Emails are on their way", gone: "Nobody is waiting there any more. Reload the page to see the list as it is now.",
  figures: { customers: "Customers waiting", restaurants: "Restaurants waiting", places: "Places asked for", ready: "Places you can tell now" },
  title: "Waitlist", CUSTOMER: "Customers", RESTAURANT: "Restaurants", waiting: "{quantity} waiting", since: "Since {date}", live: "{quantity, plural, one {# restaurant live} other {# restaurants live}}",
  noStores: "No live restaurant there yet", signUpOff: "Restaurant sign-ups are off there", tell: "Tell them we're open", confirmTitle: "Tell people in {place}?",
  effect: "{quantity, plural, one {# person gets} other {# people get}} one email now. Then their address is erased and they leave the list. This can't be undone.",
  empty: "Nobody is waiting", emptyBody: "People who look for food where DJL Order isn't yet can leave their email.",
} as const;
