// Menu editor (specs/08 §6, specs/02 §6–§8). Issue copy is keyed by validation code; merchant text is never echoed.
import { allergen } from "./allergens.ts";

export const menu = {
  title: "Menu",
  live: "Live menu · version {version}",
  draftChanges: "{count, plural, one {# unpublished change} other {# unpublished changes}}",
  noChanges: "No unpublished changes",
  inReview: "Waiting for DJL Order review before it goes live",
  actions: {
    publish: "Publish menu", check: "Check menu", discard: "Discard changes", addItem: "Add item", addCategory: "Add category",
    save: "Save item", archive: "Remove from menu", soldOut: "Sold out", available: "Available", preview: "Preview",
  },
  names: { title: "Names in other languages", hint: "Customers reading DJL Order in that language see it first, with your own name beneath. Leave a language empty to show only your own name. Tickets always print your own name." },
  categories: { edit: "Edit category", save: "Save category", served: "When is it served?", servedAlways: "Whenever you're open", servedAt: "Only at certain times", servedHint: "Outside these times customers can see the items but can't order them.", addTime: "Add another time", removeTime: "Remove time {number}", timeNumber: "Time {number}", from: "From", to: "To", problem: { needsName: "Give the category a name.", needsTime: "Fill in every start and end time.", needsDay: "Choose at least one day for each time.", sameTimes: "Start and end can't be the same time." },
    add: "Add category", firstHint: "Start with a category, like Noodles or Drinks. Items go inside categories.", name: "Category name", create: "Create category", label: "Categories", all: "All items", items: "{count, plural, one {# item} other {# items}}", empty: "No categories yet" },
  items: {
    label: "Items", search: "Find an item", empty: "No items in this category yet.", noMatch: "No items match “{query}”.",
    soldOutToday: "Sold out today", soldOutUntil: "Sold out until {time}", soldOutIndefinite: "Sold out until you turn it back on",
    options: "{count, plural, one {# option group} other {# option groups}}", needsFix: "Needs a fix",
  },
  editor: {
    pickItem: "Choose an item to edit it, or add a new one.",
    newItem: "New item", name: "Name", description: "Description", descriptionHint: "Shown to customers and AI assistants. Up to 600 characters; no links or phone numbers.",
    price: "Price", priceHint: "Your in-store price. DJL Order prices must match the counter.",
    tax: "Tax category", category: "Category", maxQty: "Most per order", spice: "Spice level", spiceNone: "Not spicy",
    dietary: "Dietary tags", groups: "Option groups", noGroups: "No option groups attached.",
    allergens: "Allergens", allergensHint: "Customers with allergies rely on this. If you're not sure, say so.",
    allergensPick: "Tick at least one. Until then customers are told to ask the restaurant.",
    allergensUnknown: "Not sure", allergensNone: "None of these", allergensSome: "Contains…",
    saved: "Saved to draft", closeEditor: "Close item",
  },
  taxCategory: {
    PREPARED_FOOD: "Prepared food", BEVERAGE: "Drink", ZERO_RATED_GROCERY: "Grocery (zero-rated)", EXEMPT: "Tax exempt",
    ALCOHOL: "Alcohol (not allowed)", CANNABIS: "Cannabis (not allowed)", TOBACCO: "Tobacco (not allowed)",
  },
  taxHint: "Most dishes are prepared food. Drinks are usually “Drink”. Alcohol can't be sold on DJL Order yet.",
  dietary: {
    VEGAN: "Vegan", VEGETARIAN: "Vegetarian", HALAL: "Halal", KOSHER: "Kosher", GLUTEN_FREE_INGREDIENTS: "Gluten-free ingredients",
    DAIRY_FREE: "Dairy-free", NUT_FREE_KITCHEN_CLAIM: "Nut-free kitchen",
  },
  allergen,
  library: {
    title: "Option groups", open: "Option groups ({quantity})", body: "Make a group once, like Sugar level or Toppings, then add it to any item.", empty: "No option groups yet.", add: "New option group", editOne: "Edit {name}", usedBy: "{count, plural, =0 {not on any item} one {on # item} other {on # items}}", name: "Group name", nameHint: "Customers see this, like “Sugar level”.", rule: "How many can a customer choose?", min: "At least", max: "At most", perOption: "Most per option", options: "Options", optionName: "Option name", optionNumber: "Option {number}", extraFor: "Extra price for {name}", extraHint: "Leave the price empty if it costs nothing extra.", removeOption: "Remove {name}", addOption: "Add option", save: "Save group", attach: "Add an option group", detach: "Take {name} off this item", makeFirst: "Make one under Option groups first.",
    allergens: "Allergens: {answer}",
    allergensFor: "Allergens in {name}",
    problem: { needsName: "Give the group a name.", needsOption: "Add at least one option.", optionName: "Give every option a name.", optionPrice: "Enter an extra price like 0.75, or leave it empty.", rule: "These numbers don't work together: customers must be able to choose that many." },
  },
  order: { categories: "Change category order", items: "Change item order", save: "Save order" },
  groupRule: {
    exactly: "Customer must choose {count}", upTo: "Customer may choose up to {count}", range: "Customer chooses {min}–{max}", atLeast: "Customer must choose at least {min}",
  },
  publish: {
    title: "Publish your menu", ready: "Everything checks out. Customers and AI assistants will see this menu within a minute.",
    blocked: "Fix these before publishing", warnings: "Worth a look (won't block publishing)",
    priceJumps: "Big price changes. Confirm each one", confirmJump: "Yes, this price is right",
    confirm: "{count, plural, one {Publish # change} other {Publish # changes}}", done: "Menu published", noop: "Nothing changed. Your live menu is already up to date.",
    review: "Sent to DJL Order for a quick review. It goes live once approved, usually within a day.",
  },
  issue: {
    NO_PRICE: "Add a price", PRICE_OUT_OF_RANGE: "Price must be between $0 and $1,000", NO_TAX_CATEGORY: "Pick a tax category",
    RESTRICTED_ITEM: "Alcohol, cannabis and tobacco can't be sold on DJL Order", BAD_GROUP_BOUNDS: "Option group rules don't add up",
    DUPLICATE_STABLE_KEY: "Two entries share the same id", EMPTY_MENU: "Add at least one item", UNSAFE_TEXT: "Remove links, contact details or instructions",
    NESTING_TOO_DEEP: "Options are nested too deeply", UNKNOWN_REFERENCE: "Refers to something that no longer exists",
    NO_IMAGE: "No photo", NO_DESCRIPTION: "No description", ALLERGENS_MOSTLY_UNKNOWN: "Most items say “Not sure” for allergens",
    PRICE_JUMP: "Price changed by more than 30%", LONG_NAME: "Long name, may be cut off on phones",
  },
  photo: {
    label: "Photo", add: "Add a photo of this dish", drop: "Drop it to upload", uploading: "Uploading…", ready: "Photo ready. Save to add it to your draft.", choose: "Choose a photo", replace: "Replace", remove: "Remove photo", alt: "Photo of {name}", hint: "Drop a picture here, paste it, or choose a file. JPEG, PNG or WebP, up to 10 MB.", rights: "Upload only photos you own or may use.", none: "No photo yet",
    problem: { full: "This restaurant has reached its limit of stored photos. Photos that aren't on your menu are cleared after 30 days.", wrongType: "That file isn't a JPEG, PNG or WebP picture.", tooBig: "That picture is over 10 MB. Choose a smaller one.", notPhoto: "We couldn't read that file as a picture. Try another one.", tooMany: "Too many photos at once. Wait a few minutes and try again.", offline: "You're offline. The photo wasn't uploaded.", failed: "The photo wasn't uploaded. Try again." },
  },
  csv: {
    open: "Upload a spreadsheet", title: "Upload your menu", body: "Fill in the template in Excel, Numbers or Google Sheets, save it as CSV, then upload it here. It goes into your draft. Customers see nothing until you publish.",
    template: "Download the template", choose: "Choose a CSV file", busy: "Reading your file…", fileName: "maple-menu.csv",
    howTitle: "Sizes and options", howSizes: "Write extra prices with a plus sign. The price column is the price of the smallest size.", howGroups: "The number in brackets is how many a customer picks: (1) is exactly one, (0-3) is up to three.", howAgain: "Upload the file again after changes. Items with the same category and name are updated, and nothing is removed.",
    sample: { category: "Noodles", item: "Beef noodle soup", description: "Slow-cooked broth, hand-pulled noodles", sizes: "Regular | Large +3.00", groups: "Spice (1): Mild | Hot; Extras (0-2): Egg +2.00 | Greens +2.50", drinks: "Drinks", drink: "Jasmine tea" },
    done: "{added, plural, =0 {No new items} one {# item added} other {# items added}}, {updated, plural, =0 {none updated} one {# updated} other {# updated}}. Check them, then publish.",
    none: "No items were added. Fix the rows below and upload the file again.",
    skipped: "{count, plural, one {# row was left out} other {# rows were left out}}", skippedHint: "Fix them in your file and upload it again.", row: "Line {line}, {column}", more: "And more. Fix these first.",
    problem: {
      MISSING: "This can't be empty", BAD_PRICE: "Write a price like 12.50", PRICE_OUT_OF_RANGE: "This price is too high or too low", BAD_OPTIONS: "Follow the template, like Small | Large +1.50",
      UNKNOWN_VALUE: "Use only the words in the template", RESTRICTED_ITEM: "Alcohol, cannabis and tobacco can't be sold on DJL Order", BAD_LINK: "Use a full link that starts with https",
      UNSAFE_TEXT: "Remove links, contact details or instructions", DUPLICATE_ITEM: "This item is already in the file", TOO_MANY: "Too many options", TOO_LONG: "This text is too long",
    },
    file: {
      tooBig: "This file is over 2 MB. Take out anything that isn't your menu.", CSV_ENCODING: "We couldn't read this file. In Excel, choose “CSV UTF-8” when you save.", CSV_EMPTY: "This file has no items in it.",
      CSV_TOO_MANY_ROWS: "A file can have up to 1,000 items.", CSV_BROKEN_QUOTES: "A quotation mark in this file is never closed. Save it again from your spreadsheet.",
      CSV_MISSING_COLUMNS: "The first row needs the columns category, item_name and price. Start from the template.", CSV_MENU_TOO_LARGE: "Together with your current menu this is too much: at most 1,000 items, 100 categories and 200 option groups.",
      tooMany: "Too many uploads. Wait a few minutes and try again.",
    },
  },
  errors: {
    conflict: "Someone else changed the menu. We loaded the latest version. Please redo your last edit.",
    managersOnly: "Only managers and owners can edit the menu. You can still mark items sold out.",
    invalidPrice: "Enter a price like 12.50",
  },
  soldOut: { menuFor: "Mark {name} sold out", restoreFor: "Mark {name} back in stock", menu: "Mark sold out", today: "For the rest of today", indefinite: "Until I turn it back on", restore: "Back in stock" },
} as const;
