// Customer site, new look: the not-found page. It is shown in every area of the site and for links a person may not open,
// so it never says whether the thing exists. `title` is the heading and the tab title (the same words as common.notFound.title).
export const missing = {
  title: "Page not found",
  body: "The link may be old or mistyped, or the page belongs to another account.",
  bodyCustomer: "The link may be old or mistyped, or the page belongs to another account. If you were looking for an order, sign in with the account that placed it.",
  home: "Go to the home page",
  orders: "See your orders",
} as const;
