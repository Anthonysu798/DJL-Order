// The only place customer totals are computed (AGENTS.md §5). Steps follow specs/03 §2 in order.
import { DomainError } from "../errors.ts";
import { assertNonNegative, sumCents } from "../money/index.ts";
import { isFoodCategory, qualifiesForOntarioRelief, taxFor, totalTax, type TaxContext, type TaxLine } from "../tax/index.ts";
import { applicationFeeCents } from "./applicationFee.ts";
import { allocateProRata, lineSubtotal, unitCents } from "./lines.ts";
import { tipCents } from "./tip.ts";
import type { PriceCartInput, PricedLine, PricedQuote } from "./types.ts";

interface FoodResult {
  readonly lines: PricedLine[];
  readonly taxLines: TaxLine[];
}

/** Steps 1–4: line amounts, discount allocation, per-line tax. */
function priceFood(input: PriceCartInput, discount: bigint): FoodResult {
  const subtotals = input.lines.map(lineSubtotal);
  const lineDiscounts = allocateProRata(discount, subtotals);
  const rows = input.lines.map((line, i) => {
    const subtotal = subtotals[i] ?? 0n;
    const lineDiscount = lineDiscounts[i] ?? 0n;
    return { line, subtotal, lineDiscount, taxable: subtotal - lineDiscount };
  });
  const foodAmounts = rows.filter((r) => isFoodCategory(r.line.taxCategory)).map((r) => r.taxable);
  const tax: TaxContext = {
    province: input.province,
    rules: input.taxRules,
    ontarioFoodRelief: qualifiesForOntarioRelief(input.province, foodAmounts),
  };
  const taxLines: TaxLine[] = [];
  const lines = rows.map((r) => {
    const lineTax = taxFor(r.taxable, r.line.taxCategory, tax);
    taxLines.push(...lineTax);
    return {
      lineId: r.line.lineId,
      unitCents: unitCents(r.line),
      qty: r.line.qty,
      subtotalCents: r.subtotal,
      discountCents: r.lineDiscount,
      taxCents: totalTax(lineTax),
    };
  });
  return { lines, taxLines };
}

export function priceCart(input: PriceCartInput): PricedQuote {
  if (input.lines.length === 0) throw new DomainError("INVALID_QUANTITY", "Cart has no lines");
  const delivery = input.fulfillment === "DELIVERY" ? input.delivery : undefined;
  if (input.fulfillment === "DELIVERY" && !delivery) throw new DomainError("INVALID_AMOUNT", "Delivery orders need a delivery fee");

  const discount = assertNonNegative(input.discountCents ?? 0n, "discount");
  const food = priceFood(input, discount);
  const subtotal = sumCents(food.lines.map((l) => l.subtotalCents));
  const foodTax = sumCents(food.lines.map((l) => l.taxCents));

  // Steps 5–6: fees are always taxed at the full rate (Ontario relief covers food only).
  const feeTax: TaxContext = { province: input.province, rules: input.taxRules };
  const serviceFee = input.feePolicy.payer === "CUSTOMER" ? assertNonNegative(input.feePolicy.amountCents, "service fee") : 0n;
  const serviceFeeTaxLines = taxFor(serviceFee, "SERVICE_FEE", feeTax);
  const deliveryFee = delivery ? assertNonNegative(delivery.customerFeeCents, "delivery fee") : 0n;
  const deliveryTaxLines = taxFor(deliveryFee, "DELIVERY", feeTax);
  const serviceFeeTax = totalTax(serviceFeeTaxLines);
  const deliveryTax = totalTax(deliveryTaxLines);

  // Steps 7–9.
  const tip = tipCents(input.tip, input.fulfillment, subtotal - discount);
  const taxTotal = foodTax + serviceFeeTax + deliveryTax;
  const total = subtotal - discount + taxTotal + serviceFee + deliveryFee + tip;
  const appFee = applicationFeeCents(
    {
      feePolicy: input.feePolicy,
      serviceFeeCents: serviceFee,
      serviceFeeTaxCents: serviceFeeTax,
      deliveryMode: delivery?.mode,
      courierBilledTo: delivery?.billedTo,
      deliveryFeeCents: deliveryFee,
      deliveryTaxCents: deliveryTax,
      tipCents: tip,
      restaurantSubsidyCents: delivery?.restaurantSubsidyCents ?? 0n,
    },
    feeTax,
  );

  return {
    lines: food.lines,
    subtotalCents: subtotal,
    discountCents: discount,
    foodTaxCents: foodTax,
    serviceFeeCents: serviceFee,
    serviceFeeTaxCents: serviceFeeTax,
    deliveryFeeCents: deliveryFee,
    deliveryTaxCents: deliveryTax,
    tipCents: tip,
    taxCents: taxTotal,
    totalCents: total,
    applicationFeeCents: appFee,
    taxBreakdown: [...food.taxLines, ...serviceFeeTaxLines, ...deliveryTaxLines],
    taxRulesVersion: input.taxRules.version,
  };
}
