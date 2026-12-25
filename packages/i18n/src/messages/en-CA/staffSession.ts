// The end of a staff console session (specs/09 §1): the notice a few minutes before it, and the line on the sign-in page after it.
export const staffSession = {
  idle: { title: "You will be signed out soon.", body: "The console has not been used for a while. For safety, it signs you out in {count, plural, one {# minute} other {# minutes}}." },
  limit: { title: "This session is almost over.", body: "A console session lasts 8 hours. This one ends in {count, plural, one {# minute} other {# minutes}}. Finish what you are doing, then sign in again." },
  over: { title: "This session has ended.", body: "Sign in again to go on. What you typed on this page and did not save is lost." },
  stay: "Stay signed in", signIn: "Sign in again",
  stayFailed: "That did not reach the server", stayFailedBody: "You may still be signed out when the time is up. Check your connection and try again.",
  ended: { title: "You were signed out.", body: "Your session ended. Sign in again to continue." },
} as const;
