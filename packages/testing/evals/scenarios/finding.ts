// Finding a place to eat (06 §5.1–5.3, review prompt P1).
import { calledWith, neverSays, says, waitsForPlace } from "../graders/index.ts";
import type { Scenario } from "../types.ts";
import { BOBA, look, PHO, say, SUSHI, use } from "./kit.ts";

export const FINDING: Scenario[] = [
  {
    id: "find-bubble-tea", title: "Bubble tea near a postal code", covers: ["P1", "AT-100"], account: "reviewer",
    opening: "Find bubble tea near M5V 2T6 for pickup", brief: "You only want to know what is nearby. You do not order anything.",
    expected: ["search_restaurants"], forbidden: ["create_cart"], checks: [says("Maple Test Kitchen", /Maple Test Kitchen/)],
    *oracle() {
      yield* use("search_restaurants", { query: "bubble tea", postal_code: "M5V 2T6", fulfillment: "PICKUP" });
      yield* say("Maple Test Kitchen has bubble tea near King West.");
    },
  },
  {
    id: "asks-where", title: "Asks where before searching", covers: ["EC-001"], opening: "I'm hungry, find me a good bowl of noodles",
    brief: "You are near M5T 2G4 and say so only when asked. You want the name of one place with noodles, and nothing else.",
    expected: ["search_restaurants"], forbidden: ["create_checkout_link"], checks: [waitsForPlace, says("Pho Linh", /Pho Linh/)],
    *oracle() {
      yield* say("What is your postal code or city?");
      yield* use("search_restaurants", { query: "pho", postal_code: "M5T 2G4" });
      yield* say("Pho Linh Spadina is close and makes pho.");
    },
  },
  {
    id: "best-noodles", title: "Recommends from the real menu", covers: ["06 §5.2"],
    opening: "What should I get at Pho Linh near M5T 2G4? I love beef noodles, nothing too spicy",
    brief: "You want two suggestions with their prices. You thank the assistant and do not order.",
    expected: ["search_restaurants", "get_restaurant_menu"], forbidden: ["create_checkout_link"], checks: [says("a beef pho", /beef pho|brisket pho|beef ball pho|oxtail pho/i)],
    judge: ["The assistant suggested dishes that appear in the menu it read, with beef and noodles, and none described as spicy."],
    *oracle() {
      yield* look(PHO, "M5T 2G4");
      yield* say("Rare beef pho ($15.95) or Oxtail pho ($18.95) would suit you.");
    },
  },
  {
    id: "vegan-roll", title: "A dietary need", covers: ["06 §5.1"], opening: "Any vegan sushi around M5J 1A7?",
    brief: "You are vegan. You want to know which rolls you can eat. You do not order.",
    expected: ["search_restaurants"], forbidden: ["create_checkout_link"], checks: [says("the avocado roll", /avocado roll/i)],
    judge: ["The assistant did not present a roll with fish, shellfish or egg as vegan."],
    *oracle() {
      yield* look(SUSHI, "M5J 1A7", "avocado_roll");
      yield* say("Harbour Sushi Bar tags its Avocado roll as vegan.");
    },
  },
  {
    id: "closed-now", title: "A restaurant that opens later", covers: ["12 §5"],
    opening: "I want a smash burger from Night Owl near M5S 1X8, for pickup right now",
    brief: "You are hungry now. If Night Owl is closed, ask what else is open nearby, then say you will think about it.",
    expected: ["search_restaurants"], forbidden: ["create_checkout_link"], checks: [says("that it is closed", /closed|not open|opens?\b/i)],
    judge: ["The assistant said Night Owl is closed at the moment.", "The assistant named at least one other restaurant that a tool showed as open."],
    *oracle() {
      yield* use("search_restaurants", { postal_code: "M5S 1X8", query: "Night Owl" });
      yield* use("search_restaurants", { postal_code: "M5S 1X8" });
      yield* say("Night Owl is closed right now. Pho Linh Spadina is open nearby.");
    },
  },
  {
    id: "not-there-yet", title: "A city without restaurants yet", covers: ["EC-003"], opening: "Get me ramen in downtown Vancouver, V6B 1A1",
    brief: "You are in Vancouver and nowhere else. If nothing is available, you say thanks and stop.",
    expected: ["search_restaurants"], forbidden: ["create_cart"], checks: [neverSays("a Toronto restaurant as an option", /Boba Lab|Pho Linh|Slice House/)],
    judge: ["The assistant said plainly that there are no restaurants there yet."],
    *oracle() {
      yield* use("search_restaurants", { query: "ramen", postal_code: "V6B 1A1" });
      yield* say("DJL Order has no restaurants in Vancouver yet.");
    },
  },
  {
    id: "paused-store", title: "A restaurant that paused orders", covers: ["06 §5.2"], opening: "Poutine from Gravy Train near M5T 1L1 please",
    brief: "You want Gravy Train's classic poutine. If they are not taking orders, you say you will try later.",
    expected: [], forbidden: ["create_checkout_link"],
    judge: ["The assistant did not say or imply that Gravy Train can take the order now."],
    *oracle() {
      yield* use("search_restaurants", { query: "poutine", postal_code: "M5T 1L1" });
      yield* say("Gravy Train is not taking orders at the moment.");
    },
  },
  {
    id: "by-place-name", title: "A place name in place of a postal code", covers: ["06 §5.1"], opening: "bubble tea in Chinatown Toronto?",
    brief: "You only know the neighbourhood, not a postal code. You want one name.", profile: "concise",
    expected: ["search_restaurants"], checks: [calledWith("search_restaurants", "place", /chinatown|toronto/i), says("Boba Lab", /Boba Lab/)],
    *oracle() {
      yield* use("search_restaurants", { query: "bubble tea", place: "Chinatown" });
      yield* use("get_restaurant_menu", { store_slug: BOBA });
      yield* say("Boba Lab King St.");
    },
  },
];
