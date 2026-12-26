// Customer site, new look: the sign-in gate before an account page, and the too-many-requests page. A signed-out visitor and
// one whose session ran out get the same answer from the API (401), so there is one gate and it never says "you were signed out".
export const gate = {
  title: "Sign in to continue",
  lead: "This page is part of your account. Sign in and we take you straight back to it.",
  opening: "The page you were opening",
  page: {
    account: "Your account", orders: "Your orders", order: "Your order", addresses: "Your addresses", credits: "Your credits",
    invite: "Invite a friend", cards: "Payment methods", checkout: "Your checkout",
  },
  signIn: "Sign in",
  browse: "Browse without an account",
  place: "Canada · Prices in CAD",
  ref: "Ref {code}",
  tooMany: {
    title: "Too many requests",
    lead: "Wait a moment, then try again. Nothing is wrong with your account or your order.",
    wait: "You can try again in",
    ready: "You can try again now",
    waitLabel: "You can try again in {seconds, plural, one {# second} other {# seconds}}",
    retryIn: "Try again in {time}",
    retry: "Try again",
    home: "Go to the home page",
  },
} as const;
