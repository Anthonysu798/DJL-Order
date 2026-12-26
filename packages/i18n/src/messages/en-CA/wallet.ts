// Customer site, new look: account settings: payment methods (/account/payment-methods). The cards themselves keep their words in cards.ts.
// These cards pay from a chat only: nothing here may say they are used at checkout on the website, and there is no default card.
export const wallet = {
  title: "Payment methods",
  heading: "Payment",
  lead: "Cards for paying in a chat assistant with one tap. Checkout on this site does not use them.",
  emptyBody: "Add one to pay for an order in a chat with one tap. Checkout on this site does not use saved cards.",
  emptyNotYet: "You can save a card here once paying from a chat is available.",
  addLead: "Saved for paying in a chat. Checkout on this site does not use it.",
  secure: "Secure card form from Stripe",
  stripeNote: "Card details are saved with Stripe, our payment processor. DJL Order never stores the full number.",
  offline: "You are offline. Connect to the internet to change your cards.",
  loading: "Loading your cards",
  listLabel: "Saved cards",
};
