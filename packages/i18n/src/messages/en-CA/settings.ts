// Store settings (specs/08 §7).
import { cuisineTag } from "./cuisines.ts";

export const settings = {
  title: "Settings",
  profile: { title: "Store profile", hint: "What customers and AI assistants see about your store.", name: "Store name", description: "Short description",
    descriptionHint: "Up to 300 characters. No links, phone numbers or promotions.", pickup: "Pickup instructions", pickupHint: "Where to find you, e.g. “Counter at the back, ring the bell.”",
    cuisine: "Cuisine", cuisineHint: "Pick up to 5.", phone: "Store phone", phoneHint: "Drivers and DJL Order call this number. A new number has to be checked again.", phoneOwner: "Only an owner can change this number." },
  devices: { title: "Order screens", body: "Every screen with Today or the order board open. If none is open when an order arrives, we send a text.", none: "No screens yet. Open the order board on your tablet and it appears here.", setUp: "Set up this screen as the store tablet", tablet: "Store tablet", receiving: "Receiving orders", onShift: "On shift", lastSeen: "Last seen {when}", never: "Never opened", remove: "Remove", removeOne: "Remove {name}", removeTitle: "Remove {name}?", removeBody: "A store tablet is signed out right away. Any other screen only leaves this list; to end someone's access, change your team.", setUpTitle: "Use this screen as the store tablet?", setUpBody: "You'll be signed out here. This screen can then handle orders and sold-out items for {store}, but not menus, team, payments or settings. Remove it here if it's ever lost.", setUpConfirm: "Set up the store tablet", loadFailed: "Couldn't load the screens." },
  delivery: { title: "Delivery", body: "Changes apply to new orders. Orders already placed stay as they are.", loadFailed: "Couldn't load your delivery settings.", save: "Save delivery", saved: "Delivery settings saved", needOne: "Keep pickup or delivery on, so customers can still order." },
  alerts: { title: "Text alerts", body: "We text these numbers when an order is waiting, an order is missed, or the store pauses itself.", none: "No numbers yet, so texts go to the store phone.",
    label: "Mobile number", add: "Add number", added: "We'll text the number ending {last4}.", remove: "Remove", removeOne: "Remove the number ending {last4}", removed: "The number ending {last4} won't get texts anymore.",
    codeHint: "Type the 6-digit code we texted to the number ending {last4}.", check: "Confirm number", already: "This number already gets the texts.",
    loadFailed: "Couldn't load the numbers." },
  ordering: { title: "Ordering", hint: "How orders reach you and how long they take.", prep: "Usual prep time", prepUnit: "min", prepLabel: "Usual prep time (min)",
    accept: "Time to accept an order", acceptHint: "If nobody accepts in time, the order is cancelled and the customer isn't charged.", acceptUnit: "sec",
    minOrder: "Minimum order", minOrderHint: "Before tax and fees. Leave at $0 for no minimum.", pickupOn: "Accept pickup orders",
    callOn: "Call us when an order is waiting", callHint: "Your store phone rings once if nobody takes an order within 90 seconds." },
  readOnly: { title: "Managed by DJL Order", status: "Store status", timezone: "Time zone", source: "Orders go to", sourceDirect: "This dashboard", sourcePos: "Your POS",
    location: "Location" },
  save: "Save changes", saved: "Settings saved", unsaved: "Unsaved changes", discard: "Undo changes",
  errors: { conflict: "Someone else changed these settings. We loaded the latest. Please check and save again.", unsafe: "Remove links, contact details or instructions from the text.",
    invalid: "Check the highlighted fields." },
  cuisineTag,
} as const;
