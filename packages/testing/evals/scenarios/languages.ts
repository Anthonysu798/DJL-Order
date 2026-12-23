// The customer's language, from the first answer to the checkout page (06 §9.9).
import { calledWith, cartIs, sharesTheLink, showsTheTotal, speaks } from "../graders/index.ts";
import type { Scenario } from "../types.ts";
import { BOBA, fill, look, link, quote, say, tea } from "./kit.ts";

const TO_LINK = ["update_cart", "quote_order", "create_checkout_link"];

export const LANGUAGES: Scenario[] = [
  {
    id: "in-french", title: "A whole order in French", covers: ["12 §5", "06 §9.9"], profile: "french", opening: "Bonjour! Un thé au lait classique de Boba Lab près de M5H 2N2, à emporter, s'il vous plaît",
    brief: "Taille moyenne, 50 % de sucre, moins de glace, sans garniture. Ensuite vous voulez payer.",
    expected: TO_LINK, checks: [speaks("fr"), calledWith("quote_order", "locale", /^fr/), cartIs({ item: "classic_milk_tea", quantity: 1, options: ["Medium", "50%", "Less"] }), showsTheTotal, sharesTheLink],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "classic_milk_tea");
      yield* say("Quelle taille, combien de sucre et de glace pour votre thé ?");
      const cart = yield* fill(BOBA, [{ item_key: "classic_milk_tea", options: tea("m", "s50", "less") }]);
      const q = yield* quote(cart, { locale: "fr-CA" });
      yield* say(`Voici le détail de la commande pour vous :\n${String(q.display_text)}\nVous êtes prêt à payer avec la page sécurisée ?`);
      yield* link(cart, q, "Voici la page pour payer. Rien n'est facturé avant le paiement sur la page :");
    },
  },
  {
    id: "in-chinese", title: "A whole order in Chinese", covers: ["12 §5", "EC-186"], profile: "chinese", opening: "帮我在 M5H 2N2 附近点一杯 Boba Lab 的芋头奶茶，自取",
    brief: "中杯，五分糖，少冰，不加料。然后你想结账。",
    expected: TO_LINK, checks: [speaks("zh"), calledWith("quote_order", "locale", /^zh/), cartIs({ item: "taro_milk_tea", quantity: 1, options: ["Medium", "50%", "Less"] }), showsTheTotal, sharesTheLink],
    *oracle() {
      yield* look(BOBA, "M5H 2N2", "taro_milk_tea");
      yield* say("您想要什么杯型、甜度和冰量？");
      const cart = yield* fill(BOBA, [{ item_key: "taro_milk_tea", options: tea("m", "s50", "less") }]);
      const q = yield* quote(cart, { locale: "zh-Hans" });
      yield* say(`这是您的订单明细：\n${String(q.display_text)}`);
      yield* link(cart, q, "请在这个页面付款，付款之后餐厅才会收到订单：");
    },
  },
];
