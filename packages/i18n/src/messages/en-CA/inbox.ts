// The console's bell (specs/09 §17): what each kind of notice is called, and the words around the list.
export const inbox = {
  kind: {
    STORE_SUBMITTED: "Ready for review", EXCEPTION_OPENED: "New problem", CASE_OPENED: "New support case", CASE_REPLIED: "The customer answered",
    SWITCH_ON: "Switch turned on", SWITCH_OFF: "Switch turned off", STAFF_GRANTED: "Role given", STAFF_ROLE_CHANGED: "Role changed", STAFF_REVOKED: "Role taken away",
    ROLE_YOURS: "Your role", FEE_PROPOSED: "Fee change proposed",
  },
  store: "A store", decide: "Waits for a decision", markOne: "Mark as read: {title}", more: "Show older",
  failed: "The notifications could not be loaded", failedBody: "Check your connection, then try again.",
  unreadMany: "Notifications, more than 99 unread", many: "99+",
  emptyBody: "New problems, support cases, stores to review and changes to switches, fees and staff show up here. They are kept for 30 days.",
} as const;
