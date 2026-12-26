// Customer site, new look: sign up (/account/sign-in, step 3: the name of somebody new). Offers by email are a
// separate, optional yes (CASL): never worded as part of creating the account.
export const signup = {
  title: "Create your account",
  lastStep: "Last step",
  heading: "Finish your account",
  lead: "Add your name, so the restaurant knows who an order is for.",
  emailKind: "Email",
  verified: "Verified",
  firstName: "First name",
  lastName: "Last name",
  label: { title: "The restaurant will see", empty: "Your name", kind: "Order label" },
  offers: { title: "Send me DJL Order offers by email", note: "Optional. You can unsubscribe at any time." },
  submit: "Create account",
  creating: "Creating your account",
  agree: "By creating an account you agree to the {terms} and the {privacy}.",
  offersUnsaved: "You are signed in. We could not save your choice about offers: you can turn them on in your account.",
  continue: "Continue",
  errors: {
    first: "Enter your first name.",
    last: "Enter your last name.",
    name: "Check your name and try again.",
    generic: "We could not create your account. Try again.",
  },
};
