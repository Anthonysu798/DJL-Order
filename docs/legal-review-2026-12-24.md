# Legal-risk review, 24 December 2026

Three read-only reviews of the repo: customer terms and refunds, privacy, and the restaurant side (agreement, sales page, business model). **This is not legal advice.** It is a list of what a Canadian lawyer and an accountant should look at before real money moves, in the order that matters. Several statute sites refused automated reading, so section numbers marked "unverified" in the working notes rest on law-firm and regulator summaries. Counsel must confirm every one.

What was changed in code after this review is at the end. Everything else is open.

## Stop before the first real order

| # | What is wrong | Where | Who fixes it |
|---|---|---|---|
| 1 | **No company.** Every contract names only the brand "DJL Order". There is no legal entity, address, phone or working email. Without a corporation the founder contracts personally. | `legal.terms.*`, `onboarding.agreement.*`, `features/shop-help/contact.ts` (falls back to an `.example` address) | Owner: incorporate, register the name, clear the trademark. Then name the entity in terms, footers, emails and invoices. |
| 2 | **Restaurants sign terms that do not exist.** The agreement step takes a tick and a typed name for "the DJL Order merchant terms"; no such document is written or linked. At best the contract is five bullet points: no liability limit, no right to change fees or suspend, no authority to take fees or issue refunds on the restaurant's Stripe account. | `onboarding/steps/AgreementForm.tsx`, `MERCHANT_AGREEMENT_VERSION` | Lawyer writes the merchant agreement (26 clauses listed in the review notes). Then link it, bump the version, re-sign. |
| 3 | **Customer terms and privacy policy are unreviewed drafts**, shown with a "this is a draft" banner, and nothing stops live payments on them. | `legal.ts`, `termsVersion.ts` (`…-draft`), `LegalPage.tsx` | Lawyer review. Code: refuse live mode while the version ends in `-draft`. |
| 4 | **Tax on the $1 fee before a GST/HST number and an accountant's sign-off.** The code adds HST and takes $1.13; the summary said "$1". | `specs/04` §Model A, `tasks/STATUS.md` | Accountant: registration, the model, monthly invoices, QST before Quebec. |
| 5 | **The sales page states as fact things that are not live**: orders "from ChatGPT and Claude" (neither listing is submitted), "we book the courier", "we text your store phone", "every assistant". Competition Act s. 74.01: penalties up to $10 million, and private parties can now bring cases. | `landing.ts` | Text fix on `/restaurants` (needs the owner: that page changes with its design artifact). |
| 6 | **Privacy policy says things the code does not do.** "Contact details and addresses are encrypted" (email, names, postal code and the exact map point are plain). "We delete or anonymize the rest" (most sweeps are not built). "Your cart is kept in your own browser" (it is in the database). | `legal.privacy.*` vs `packages/db` schema, `apps/worker` | Text fixes now; retention sweeps are code plus a decision on periods. |
| 7 | **Data leaves Canada and nobody is told.** The site runs in a US region and nine US companies receive personal data. The policy does not say so. Quebec needs an impact assessment first; the waitlist already accepts Quebec and Alberta emails. | `apps/web/vercel.json`, `legal.privacy.share` | Disclose, or move the region. Lawyer for Quebec. |
| 8 | **No breach process.** No runbook, no register, no real security address. Reporting a breach with real risk of harm is mandatory federally. | `docs/runbooks/`, `SECURITY.md` | Owner names who decides; write the runbook and templates. |
| 9 | **Customers get no lasting copy of the agreement.** The confirmation email is a greeting and a link that stops working after 24 hours. Ontario and Quebec rules for online contracts expect a copy with the terms. | `notify.customer.order_placed`, `customer.receipt` topic is never sent | Code: a receipt email with items, taxes, fees, seller, and the terms. |
| 10 | **Email footers break CASL.** The waitlist "we're open" email has no mailing address and no unsubscribe. Penalties up to $10 million. | `notify.ts`, `postmarkSender.ts` | Needs the legal name and address (#1), then one footer on all email. |

## High, before marketing spend

- **"No commission, ever" / "never"** in the sales page and all 28 opening lines, while the plan includes fee increases and a paid tier. Decide whether "ever" is a promise; if so, put it in the contract.
- **Savings calculator** compares a pickup order here with a 25% delivery commission elsewhere. Not like for like. Say what is compared and that it is an estimate.
- **"Restaurant prices. One flat $1 fee."** A per-order fee beside per-item prices is the drip-pricing pattern the Competition Bureau won against Cineplex and is suing DoorDash over. The design (fee stated early, all-in total before Pay) is good; whether it is enough needs a written opinion. This is the largest dollar exposure.
- **"In-store prices"** is claimed for every restaurant with no attestation or check.
- **"100% of the tip goes to the courier"** is promised where the restaurant's own drivers are used and DJL cannot enforce it.
- **"Customers pay you, not us. We never hold your money."** Not true when DJL bills the courier or when a credit is used. Money passed on to couriers may also make DJL a payment service provider or a money services business: get an opinion before turning on courier billing to DJL. Launching with pickup and the restaurant's own courier account avoids the question.
- **Logos of ChatGPT, Claude, Gemini and others** on the sales page. OpenAI's brand rules allow the words, not the logo, and not in a headline. Use names in text and a plain "not affiliated" line.
- **A restaurant can accept an order with dishes removed** and the customer terms never say so; the customer has no cancel path.
- **Pay in chat** contradicts "you always pay on our page", and the chat panel shows no refund rule.
- **The acceptance record is thin**: no hash of the text shown, no language, no signer's title, no copy sent.
- **AI assistant section of the privacy policy** understates what is stored (kitchen notes, problem reports including allergy reactions) and does not say what is sent to OpenAI and Anthropic.
- **Fraud fingerprints survive account deletion** with no end date and no mention in the policy.
- **Restaurant owners, staff and drivers** are covered by no privacy notice at all.

## Missing clauses

Customer terms have no limitation of liability, no warranty disclaimer, no changes clause, no account suspension, no complaints route, no age, no substitutions, no group-order rule, no governing-language line. Keep them free of arbitration and class-action waivers: those are void for consumers in Ontario and Quebec.

Quebec stays closed in code until the French text is reviewed (French must come first there) and the billing-system question is answered.

## Decisions only the owner can make

1. Incorporate, and where. The legal name, a mailing address and a phone line.
2. Who the privacy officer is, and who decides whether a breach must be reported.
3. Whether "no commission, ever" is a commitment.
4. Launch without courier billing to DJL until counsel answers the payments question.
5. Names instead of logos for the assistants.
6. Retention periods (delivery addresses, courier locations, fraud fingerprints).
7. Which languages may show the signing step. The 28 new setup languages are machine drafts.
8. Minimum age (the spec says 16).

## Changed in code on the same day

Only wording in the restaurant setup strings (`onboarding.*`, all four site languages), where the old line said more than the code or a contract backs:

- "0% commission. You keep your menu prices." became "0% commission. We take no share of your food sales." (The Simplified Chinese line had said "you decide your menu prices", against the price rule below it.)
- The fee is "$1.00 … plus tax".
- Prices "must not be higher than" in store, was "must match" (which also forbade charging less).
- Refunds "come out of your Stripe account, because you are the seller", was "DJL Order helps with disputes".
- "DJL Order never holds your money" was dropped from the Stripe line.
- Tips: with a courier company the tip goes to the courier; with own drivers the restaurant "must give every tip to the driver".
- The food licence is "reviewed by DJL Order", was "checked".
- A line under the agreement says the English terms are the ones signed when the page is read in another language.

Not changed: the customer terms, the privacy policy, the sales page, emails, and any code path. Each needs the owner or counsel first.
