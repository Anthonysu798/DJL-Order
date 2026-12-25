// Staff sign-in page in the console (09 §1).
export const access = {
  search: "Search staff", didReset: "Sign-in reset", figures: { staff: "People with a role", passkey: "With a passkey", bare: "Without a second step", locked: "Locked for now" },
  title: "Staff sign-in", mine: "Your passkeys", mineBoth: "You can also use your authenticator app.", minePasskeys: "Add one on a second device too, so a lost laptop doesn't lock you out.",
  staff: "Everyone with a staff role", staffHint: "Lost phone or laptop? Check who is asking by voice or in person, then reset their second step.",
  passkeys: "{quantity, plural, one {# passkey} other {# passkeys}}", authenticator: "Authenticator app", nothing: "No second step yet", you: "you", seen: "In the console {when}", never: "Never in the console", locked: "Locked until {when}",
  reset: "Reset", resetOne: "Reset {name}", resetTitle: "Reset sign-in for {name}?", resetConfirm: "Reset sign-in",
  resetEffect: "Their passkeys and authenticator stop working and they are signed out everywhere. They sign in by email and set up a new one. Every admin gets an email. Write how you checked who they are.",
  ownRole: "You can't change your own role", did: { give: "Role given", change: "Role changed", remove: "Role removed" },
  role: {
    label: "Role", current: "current",
    SUPPORT: "Answers support cases and customer reports. Can cancel an order and give small refunds.",
    OPS: "Everything Support does, with larger refunds, plus stores, places and the waitlist. Can turn switches off, not on.",
    FINANCE: "Proposes fee changes and settles payment problems and refunds. No support cases and no customer contact details.",
    ADMIN: "Everything, including approving fees, turning switches on, privacy requests, the audit log and staff roles.",
  },
  give: {
    button: "Give a role", title: "Give someone a staff role", email: "Their email", emailHint: "They sign in to the console with this address.", emailWrong: "Type a full email address.", confirm: "Give role",
    effect: "They sign in with this address and set up a second step before the role works. If the address has no account yet, one is made. Every admin gets an email.",
  },
  change: { button: "Change role", one: "Change role of {name}", title: "Change the role of {name}?", confirm: "Change role", effect: "The new role works from their next click. Every admin gets an email." },
  remove: {
    button: "Remove", one: "Remove the role of {name}", title: "Remove the role of {name}?", confirm: "Remove role",
    effect: "Their role is removed, they are signed out everywhere, and their staff passkeys and authenticator are deleted. They can be given a role again later. Every admin gets an email.",
  },
  errors: {
    OWN_ROLE: "You can't change your own role. Another admin has to do it.", LAST_ADMIN: "This is the only admin. Make someone else an admin first.", ALREADY_STAFF: "This person already has a role. Change it in the list instead.",
    ACCOUNT_NOT_ACTIVE: "This account is locked or being deleted, so it can't be given a role.", gone: "This person no longer has a staff role. Reload the page to see the list as it is now.", email: "That email address wasn't accepted. Check it and try again.",
  },
} as const;
