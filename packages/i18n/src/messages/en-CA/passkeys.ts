// Passkeys (SEC-014, SEC-015): for restaurant people and staff. "Passkey" is the word phones and computers use.
export const passkeys = {
  title: "Your sign-in", body: "A passkey signs you in with your face, fingerprint or device PIN. No code to wait for, and it only works on DJL Order.",
  signIn: "Sign in with a passkey", use: "Use my passkey", orCode: "Or type a code from your authenticator app.", none: "No passkeys yet.", loadFailed: "Your passkeys couldn't load.",
  add: "Add a passkey", addTitle: "Add a passkey", addBody: "Your device will ask for your face, fingerprint or PIN. Only add one on a device that is yours.", create: "Create a passkey",
  name: "Name", nameHint: "So you can tell your devices apart.", used: "Last used {date}", added: "Added {date}",
  remove: "Remove", removeOne: "Remove {name}", removeTitle: "Remove {name}?", removeBody: "It stops working here right away. You can also delete it from your device's passwords.",
  again: "To add a passkey, sign in again first.",
  problem: {
    none: "No passkey was used. If you don't have one yet, sign in by email and add it in Settings.", canceled: "Nothing was changed. Try again when you're ready.", exists: "This device already has a passkey for DJL Order.",
    refused: "That passkey didn't work. Try again, or sign in another way.", limit: "You have 10 passkeys. Remove one first.", last: "This is your only second step. Add another one first.", failed: "That didn't work. Try again.",
  },
} as const;
