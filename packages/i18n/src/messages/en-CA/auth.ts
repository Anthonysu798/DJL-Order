// Merchant sign-in (passwordless email code, specs/10 SEC-014) and session states.
export const auth = {
  signUp: { title: "Put your restaurant on DJL Order", lead: "0% commission on orders. We'll email you a code, no password.", firstName: "First name", lastName: "Last name", continue: "Continue", newHere: "New to DJL Order?", cta: "Set up your restaurant", signIn: "Sign in", haveAccount: "Already on DJL Order?" },
  title: "Sign in to DJL Order",
  lead: "Restaurant dashboard. We'll email you a 6-digit code, no password.",
  email: { label: "Work email", hint: "Use the email your restaurant signed up with.", submit: "Email me a code" },
  code: {
    label: "6-digit code",
    hint: "Sent to {email}. It expires in 10 minutes.",
    submit: "Sign in",
    resend: "Send a new code",
    changeEmail: "Use a different email",
  },
  errors: {
    invalidEmail: "Enter an email like name@restaurant.ca.",
    wrongCode: "That code isn't right. Check the latest email and try again.",
    expired: "This code has expired. Send a new one.",
    rateLimited: "Too many codes requested. Wait 15 minutes, then try again.",
    generic: "We couldn't sign you in. Try again.",
  },
  devMailbox: "Local development: codes arrive in Mailpit at 127.0.0.1:18025.",
  signedOut: "You're signed out.",
  noStores: {
    title: "No stores yet",
    body: "Your account isn't linked to a restaurant. Ask the owner to invite you, or set up your own store.",
  },
  codeEmail: { subject: "Your DJL Order sign-in code", body: "Your DJL Order sign-in code is {code}. It expires in 10 minutes. If you didn't ask for it, ignore this email." },
  phoneCode: { sms: "DJL Order: {code} is the code to confirm your restaurant's phone. It expires in 10 minutes. We never ask for it by phone.", alerts: "DJL Order: {code} is the code to get order alerts for {store} by text. If you didn't expect this, ignore it and you won't get any." },
} as const;
