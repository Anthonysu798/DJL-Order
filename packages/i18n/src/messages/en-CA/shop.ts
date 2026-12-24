// Customer website (specs/07 UX-001…005): landing, search, store page, item sheet and cart. Prices named here are the
// published flat fee; every other amount comes from the server.
export const shop = {
  shell: { cart: "Cart", cartCount: "{count, plural, =0 {Cart, empty} one {Cart, # item} other {Cart, # items}}", skip: "Skip to content", main: "Main", footer: "Site links", help: "Help", terms: "Terms", privacy: "Privacy", refunds: "Refunds", accessibility: "Accessibility", forRestaurants: "For restaurants" },
  home: {
    metaTitle: "Order from local restaurants", metaDescription: "Restaurant prices and one flat $1 fee. Order pickup or delivery here, or ask ChatGPT or Claude.",
    title: "Restaurant prices. One flat $1 fee.",
    lead: "Order from local restaurants here, or just ask ChatGPT or Claude.",
    slip: "Example: what someone asks for, and the order it becomes", slipItem: "Classic milk tea", slipOptions: "Medium, less sugar",
    assistantTitle: "Order from a chat", assistantLead: "Tell your assistant what you feel like and where you are. It finds places that are open, builds the cart and gives you a link to pay.",
    prompts: { one: "Two milk teas for pickup near M5V, less sugar", two: "Pho for four people, delivered, under $80", three: "What's open near Queen West with vegetarian options?" },
    assistantPay: "You always pay on our page, never inside the chat.", openChatgpt: "Open in ChatGPT", openClaude: "Open in Claude", assistantSoon: "DJL Order for ChatGPT and Claude isn't open to everyone yet.",
    moneyTitle: "What you pay", money: { food: "Food", foodNote: "The restaurant's own prices", fee: "DJL Order", feeNote: "$1.00 per order, the same here and in a chat", tax: "Tax", taxNote: "Shown before you pay", delivery: "Delivery", deliveryNote: "The courier's price, only when you choose delivery", tip: "Tip", tipNote: "Starts at none. All of it goes to the courier." },
    chargeTitle: "When your card is charged", chargeBody: "We place a hold when you order and charge it only after the restaurant accepts. If they can't make it, the hold is released.",
    restaurantsTitle: "Run a restaurant?", restaurantsBody: "No commission on your orders. Set up your menu and hours, and take orders on a tablet.", restaurantsAction: "Add your restaurant",
  },
  place: {
    label: "Postal code or neighbourhood", hint: "For example M5V 2T6 or Kensington Market", find: "Find food", useLocation: "Use my location", locating: "Finding your area…",
    denied: "We couldn't get your location. Type a postal code instead.", invalid: "Enter a postal code like M5V 2T6, or a neighbourhood or city.", notFound: "We couldn't find that place. Try a postal code.", current: "Near you", change: "Change location",
  },
  search: {
    title: "Restaurants", near: "Near {place}", whereTitle: "Where should we look?", query: "Dish, cuisine or restaurant", submit: "Search", mode: "How you want it", either: "Pickup or delivery", pickup: "Pickup", delivery: "Delivery",
    price: "Price", priceUpTo: "Up to {level}", dietary: "Dietary", clear: "Clear filters",
    count: "{count, plural, =0 {No restaurants} one {# restaurant} other {# restaurants}}", countMore: "{count, plural, one {First # restaurant} other {First # restaurants}}", more: "Show more", distance: "{km} km",
    open: "Open", opensAt: "Opens at {time}", openUntil: "Open until {time}", closed: "Closed", pickupReady: "Pickup in about {minutes} min", deliveryEta: "Delivery {low}–{high} min", deliveryFee: "{low}–{high}", matches: "Has {items}", priceLevel: "Price level {level} of 4",
    loading: "Looking for restaurants…", errorTitle: "Search didn't load", errorBody: "Check your connection and try again.",
    empty: { NO_LIVE_STORES_NEARBY: { titleIn: "DJL Order isn't in {place} yet", title: "No restaurants here yet", body: "We're not in this neighbourhood yet. Try another postal code." }, ALL_CLOSED: { title: "Everything nearby is closed", body: "Try again later, or look around another neighbourhood." }, NO_MATCH: { title: "Nothing matches", body: "Try a different dish or clear the filters." } },
  },
  store: {
    metaDescription: "Menu and prices for {store} in {city}. Order pickup or delivery with one flat $1 fee.",
    open: "Open for orders", closed: "Closed right now", paused: "Not taking orders right now", prep: "Usually ready in {minutes} min", closing: "Closing soon", closingNote: "Closing soon, so it isn't taking online orders. You can look at the menu.", nothing: "Nothing available right now", nothingNote: "Everything on this menu is sold out or not served right now. Check back later.", opensAt: "Opens {time}.", closedNote: "You can look at the menu. Ordering starts again when the restaurant opens.", pausedNote: "The restaurant paused online orders. You can look at the menu and try again soon.",
    pickup: "Pickup", delivery: "Delivery", categories: "Menu sections", searchLabel: "Search this menu", noMatch: "Nothing on this menu matches “{query}”.", clearSearch: "Clear search",
    soldOut: "Sold out", servedAt: "Served {times}", notServedNow: "Not served right now", from: "From {price}", allergens: "Contains {list}", allergensNone: "The restaurant lists none of the 12 main allergens", allergensUnknown: "Allergens: ask the restaurant",
    allergenNote: "Allergen info comes from the restaurant and may be incomplete. If you have a severe allergy, call the restaurant before ordering.", spice: "Spice level {level} of 3", emptyMenu: "This menu is empty right now.",
  },
  item: {
    close: "Close", required: "Required", chooseOne: "Choose 1", chooseCount: "Choose {count}", chooseUpTo: "Choose up to {count}", chooseRange: "Choose {min} to {max}", chooseThis: "Choose an option for {group}.", quantity: "Quantity", more: "One more {name}", fewer: "One fewer {name}",
    instructions: "Special instructions", instructionsHint: "The kitchen will try. Extra charges can't be added here.", left: "{count, plural, one {# character left} other {# characters left}}", add: "Add · {price}", adding: "Adding…",
    replaceTitle: "Start a new cart?", replaceBody: "Your cart has items from {current}. Each order goes to one restaurant, so adding this clears it.", replaceYes: "Clear cart and add", replaceNo: "Keep my cart",
    added: "{name} added to your cart",
  },
  bar: { view: "View cart", items: "{count, plural, one {# item} other {# items}}" },
  cart: {
    title: "Your cart", from: "From {store}", addMore: "Add more items", loading: "Loading your cart…", emptyTitle: "Your cart is empty", emptyBody: "Find something good nearby.", browse: "Find restaurants", errorTitle: "Your cart didn't load", errorBody: "Your items are saved. Try again.",
    remove: "Remove", removeItem: "Remove {name}", soldOut: "No longer available. Remove it to continue.", note: "Note", mode: "How you want it", kitchenNote: "Note for the kitchen", kitchenNoteHint: "For the whole order, up to 200 characters.", saveNote: "Save note",
    price: "Price", pricing: "Getting the full price…", priceWait: "Fees and tax come next.", deliveryNote: "Add your address at checkout to see the exact delivery price.", totalUpTo: "Total (up to)", total: "Total", checkout: "Continue to checkout", checkoutTotal: "Continue to checkout · {total}", nothingYet: "You won't be charged yet.",
    repriced: "The price was refreshed. Check the total, then continue.", inCheckout: "This order is already at checkout. Finish paying in that tab, or start a new cart.", startNew: "Start a new cart",
  },
  errors: {
    paused: "The restaurant just paused online orders. Try again in a few minutes.", closed: "The restaurant is closed right now. Your cart is saved for a while.", ordering: "Ordering is paused right now. Try again soon.", payments: "The restaurant can't take card payments right now. Try again in a few minutes.",
    unavailable: "Something in this order just sold out. Remove it or pick something else.", options: "Choose the required options first.", fulfillment: "The restaurant doesn't offer that right now. Try the other option.", rate: "Too many changes in a row. Wait a minute, then try again.", offline: "You're offline. Reconnect and try again.",
    locked: "This order is already at checkout.", limit: "That's more than one order can hold.", minimum: "This restaurant's minimum order is {amount} before fees and tax.", generic: "That didn't work. Nothing was charged. Try again.",
  },
  help: {
    title: "Help", lead: "Short answers to the questions people ask most.",
    fees: { q: "What does DJL Order charge?", a: "A flat $1.00 per order, the same on this site, in ChatGPT and in Claude. Food is at the restaurant's own prices, and tax is shown before you pay." },
    charged: { q: "When is my card charged?", a: "We place a hold when you order. The charge goes through only when the restaurant accepts. If they decline or don't answer, the hold is released; your bank may take a few days to show it." },
    cancel: { q: "Can I cancel?", a: "Yes, until the restaurant accepts. Open your order page and choose cancel. After that, contact the restaurant or us." },
    wrong: { q: "Something was missing or wrong", a: "Open your order page or reply to your receipt and tell us what happened. We'll sort it out with the restaurant." },
    allergy: { q: "I have a food allergy", a: "Allergen details come from the restaurant and may be incomplete. If your allergy is severe, call the restaurant before you order. If you are having a reaction, call 911." },
    chat: { q: "How does ordering in ChatGPT or Claude work?", a: "Your assistant searches restaurants, builds your cart and shows the full price. You get a link to our page to add your details and pay. The assistant never sees your card or your street address." },
    contactTitle: "Still stuck?", contactBody: "Email {email} with your order code. Leave out card numbers.",
  },
} as const;
