// /account/connect (06 §11): somebody lets ChatGPT or Claude use their account.
export const connect = {
  title: "Connect ChatGPT or Claude",
  lead: "Let your assistant use this DJL Order account.",
  over: "This connection attempt is over. Start again in your assistant.",
  as: "You are signed in as {email}.",
  may: "What it may do",
  can: { carts: "Build carts and prepare orders for you", orders: "See your orders and their status", addresses: "Use your saved addresses, without seeing the street" },
  never: "It can’t change your account, and every payment still needs your tap. You can disconnect it in the assistant at any time.",
  action: "Connect",
  stranger: "Only continue if you started this in your assistant yourself. The next page names the app that is asking: allow it only if it is ChatGPT or Claude. If somebody sent you this link, close the page.",
  again: "For your safety, sign in once more to connect an assistant.",
  againAction: "Sign in again",
  failed: "That didn’t work. Try again in a moment.",
} as const;
