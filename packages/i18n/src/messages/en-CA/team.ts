// Team (specs/08 §2, §7).
export const team = {
  title: "Team",
  members: "Members", membersHint: "People who can sign in to this store's dashboard.", you: "You",
  role: { OWNER: "Owner", MANAGER: "Manager", STAFF: "Staff" },
  roleHint: {
    OWNER: "Everything, including payouts, agreements and removing people.",
    MANAGER: "Menu, hours, settings, refunds up to $50, inviting staff.",
    STAFF: "Order board, sold-out items, busy mode and short pauses.",
  },
  allStores: "All stores", stores: "{count, plural, one {# store} other {# stores}}", lastActive: "Active {time}", neverActive: "Not signed in yet", pending: "Invite sent · expires {time}",
  invite: { title: "Invite someone", email: "Work email", role: "Role", send: "Send invite", sent: "Invite sent to {email}",
    hint: "Tell them to sign in to DJL Order with this email within 72 hours; they'll join automatically. (Invite emails arrive in a later release.)", ownerOnly: "Only owners can invite managers and owners." },
  remove: { action: "Remove", confirm: "Remove {name}", body: "They lose access to this store's dashboard immediately. Orders they handled stay in your history.",
    lastOwner: "A store needs at least one owner. Make someone else owner first." },
  errors: { roleNotAllowed: "Your role can't make this change.", alreadyMember: "That person is already on the team.", invalidEmail: "Enter an email address like name@restaurant.ca" },
  empty: "Only you so far. Invite your staff so they can run the order board.",
} as const;
