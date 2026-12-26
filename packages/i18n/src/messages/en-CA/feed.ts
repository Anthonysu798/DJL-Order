// Customer site, new look: the home feed (food types, order again, the rows of restaurants, ordering from a chat).
// The fee wording stays in shop.home.* and frame.receipt.*: nothing here names a price, a rating or a count. The
// "asks" are examples of what a person can type to an assistant, each one something the tools can do.
export const feed = {
  title: "Home",
  cats: { label: "Food types", back: "Scroll food types back", forward: "Scroll food types forward" },
  cat: {
    pizza: "Pizza", burgers: "Burgers", sushi: "Sushi", bubbleTea: "Bubble tea", pho: "Pho", dumplings: "Dumplings", ramen: "Ramen", chicken: "Chicken", tacos: "Tacos",
    curry: "Curry", salads: "Salads", noodles: "Noodles", fries: "Fries", sandwiches: "Sandwiches", bbq: "BBQ", dessert: "Dessert", coffee: "Coffee", breakfast: "Breakfast",
  },
  chips: { label: "Filters", price: "$ and $$", clear: "Clear all" },
  ask: { picked: "You picked {food}. Say where to look." },
  again: { title: "Order again", action: "Reorder" },
  row: { previous: "Previous", next: "Next" },
  quick: { title: "Pickup in {minutes} minutes or less" },
  cuisines: { title: "Explore by cuisine" },
  band: {
    title: "Rather just ask?", lead: "DJL Order works inside ChatGPT and Claude. Say what you want and where, then pay on the checkout page.",
    chatgpt: "ChatGPT", claude: "Claude", examples: "Examples of what people ask", pause: "Pause the examples", play: "Play the examples",
  },
  asks: {
    one: "Two bowls of pho for pickup at 6", two: "Pizza for four under $60, delivered", three: "What is open now for dumplings near M5V?", four: "Order my last bubble tea again",
    five: "A vegetarian lunch I can pick up in 15 minutes", six: "Add a cola to my cart", seven: "Halal places that deliver to M5V tonight", eight: "Start a group order for fried chicken with two friends",
  },
  list: { all: "All restaurants", near: "{what} near {place}", nearYou: "{what} near you", matching: "Matching restaurants" },
  empty: { body: "Try another food type, or clear the filters to see every restaurant near you.", reset: "Show all restaurants" },
} as const;
