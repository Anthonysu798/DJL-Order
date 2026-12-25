// What an account page shows in its own place when nobody is signed in (the API answered 401): the "Sign in to
// continue" screen, whose button leads to the customers' sign-in page and back to `next`. The email-and-code form that
// used to sit here is on that page now, and so is the development mailbox link.
import { SignInGate } from "../shop-states/index.ts";

export function AccountSignIn({ next }: { readonly next: string; readonly showDevMailbox: boolean }) {
  return <SignInGate next={next} />;
}
