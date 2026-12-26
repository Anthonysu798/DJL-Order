// Customer site, new look: the sign-in code step (/account/sign-in, step 2). The wording never says whether an
// address has an account: the same code is sent either way.
export const verify = {
  title: "Enter your code",
  heading: "Enter the code",
  back: "Back",
  lead: "We sent a 6-digit code to {email}.",
  change: "Change",
  codeLabel: "6-digit code",
  checking: "Checking the code",
  confirmed: "Code confirmed",
  wrong: "That code is not right. Check the latest email and try again.",
  triesLeft: "{count, plural, one {# try left.} other {# tries left.}}",
  expired: "This code no longer works: it expired, or it was tried too many times. Get a new one.",
  noCode: "No code yet?",
  resend: "Send a new code",
  resendIn: "in {time}",
  resending: "Sending a new code",
  resent: "New code sent",
  tryAgain: "Try again",
  again: { title: "Get a new code", send: "Email me a new code" },
  errors: { generic: "We could not check the code." },
};
