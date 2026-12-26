// Customer site, new look: ordering in a chat assistant (/chat). The offer, the example order and the "what you pay" rows
// are the sentences of shop.home.*, used as they are; only what that page did not already say is here.
export const chatOrder = {
  title: "Order by chat",
  metaTitle: "Order food from a chat",
  metaDescription: "Ask ChatGPT or Claude for food from local restaurants. Restaurant prices, one flat $1 fee, and you always pay on our page.",
  examples: "Things people ask", pause: "Pause the examples", play: "Play the examples", example: "Example",
  asks: {
    four: "Dumplings for two, pickup near M5V", five: "Pizza for four under $60, delivered to M5V", six: "What can I pick up near Chinatown right now?",
    seven: "A vegetarian lunch for pickup near King West", eight: "Bubble tea near M5V, half sugar",
  },
  how: {
    title: "How it works",
    ask: { title: "Say what you want and where", body: "A postal code or a neighbourhood is enough." },
    cart: { title: "Your assistant builds the cart", body: "It searches restaurants that are open and shows the full price." },
    pay: { title: "Pay on our page", body: "You get a link to add your details and pay." },
  },
} as const;
