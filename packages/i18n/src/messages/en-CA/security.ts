// Customer site, new look: account settings: sign-in and security (/account/security). It states only what is true for
// customers: a code by email, no password, and signing out of this browser.
export const security = {
  title: "Sign-in and security",
  lead: "DJL Order has no passwords. You sign in with a 6-digit code sent to your email.",
  codes: {
    title: "One-time codes",
    email: "Code by email",
    noEmail: "Sent to the email you sign in with",
    note: "Each code works once and stops working after 10 minutes.",
  },
  device: {
    title: "This device",
    name: "This browser",
    tag: "Signed in",
    body: "You are signed in on this browser.",
    signOut: "Sign out",
    failed: "You are still signed in. Check your connection and try again.",
  },
} as const;
