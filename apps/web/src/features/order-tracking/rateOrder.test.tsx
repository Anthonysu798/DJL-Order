import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RateCard } from "./RateOrder.tsx";

const draw = (saved: { food: number | null; delivery?: number | null }) => renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}><RateCard saved={saved} storeName="Boba Lab" onSave={async () => undefined} /></I18nProvider>);

it("five radio buttons with words for the food, and five more only when it was delivered", () => {
  const pickup = draw({ food: null });
  expect(pickup.match(/type="radio"/g)).toHaveLength(5);
  expect(pickup).toContain("1 star<");
  expect(pickup).toContain("5 stars<");
  expect(pickup).toContain('disabled="">Send</button>');
  expect(draw({ food: null, delivery: null }).match(/type="radio"/g)).toHaveLength(10);
});

it("shows what was given; the button comes back when other stars are picked", () => {
  const out = draw({ food: 3 });
  expect(out.match(/<label class="on"/g)).toHaveLength(3);
  expect(out).not.toContain("<button");
  expect(out).toContain("never who gave what");
});
