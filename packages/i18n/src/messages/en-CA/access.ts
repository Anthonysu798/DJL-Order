// Staff sign-in page in the console (09 §1).
export const access = {
  search: "Search staff", didReset: "Sign-in reset", figures: { staff: "People with a role", passkey: "With a passkey", bare: "Without a second step", locked: "Locked for now" },
  title: "Staff sign-in", mine: "Your passkeys", mineBoth: "You can also use your authenticator app.", minePasskeys: "Add one on a second device too, so a lost laptop doesn't lock you out.",
  staff: "Everyone with a staff role", staffHint: "Lost phone or laptop? Check who is asking by voice or in person, then reset their second step.",
  passkeys: "{quantity, plural, one {# passkey} other {# passkeys}}", authenticator: "Authenticator app", nothing: "No second step yet", you: "you", seen: "In the console {when}", never: "Never in the console", locked: "Locked until {when}",
  reset: "Reset", resetOne: "Reset {name}", resetTitle: "Reset sign-in for {name}?", resetConfirm: "Reset sign-in",
  resetEffect: "Their passkeys and authenticator stop working and they are signed out everywhere. They sign in by email and set up a new one. Every admin gets an email. Write how you checked who they are.",
} as const;
