// Customer site, new look: account settings: profile. The frame's own words (title, menu) are here too, since the
// profile page is the first of the six settings pages. Name and email are shown, not edited: the API has no way to
// change them yet. "Download a copy", "Delete my account" and "Sign out" are still read from account.*.
export const profile = {
  title: "Profile",
  frame: {
    title: "Account settings",
    nav: "Settings sections",
    tab: { profile: "Profile", addresses: "Addresses", payment: "Payment", language: "Language", security: "Sign-in and security", notifications: "Notifications" },
  },
  lead: "The name and email on this account. Your email is how you sign in: we send a 6-digit code, no password.",
  name: { title: "Name", label: "Name on this account", none: "No name yet" },
  email: { title: "Email", none: "No email on this account" },
  fixed: "Your name and email cannot be changed here yet. The email is partly hidden so nobody beside you can read it.",
  more: {
    title: "More in your account",
    orders: "Orders", ordersHint: "Past orders and receipts.",
    credits: "Credits", creditsHint: "Money off your next order.",
    invite: "Invite a friend", inviteHint: "Your link and how invitations work.",
  },
  data: {
    lead: "Take a copy with you, or ask us to delete the account.",
    copyTitle: "A copy of your data",
    deleteTitle: "Delete your account",
    deleteHint: "Removes your name, contact details and addresses. We ask you to confirm first.",
    requestedTitle: "Deletion requested",
  },
  session: { title: "This device", hint: "You stay signed in here until you sign out." },
  loading: "Loading your profile",
} as const;
