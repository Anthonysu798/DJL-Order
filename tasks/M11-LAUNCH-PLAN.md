# M11 plan: everything before the first restaurants

> Status: **waiting for the owner's approval** · 2026-12-24 · Nothing here is built yet.
> Sources: the owner's answers (§1), Bites' public pages, `Bites_Canada_Engineering_V4_6_CN.pdf` (497 pages) and its contracts ZIP, our specs and code.
> Money, the domain model and the MCP server are touched, so each work package also gets its own short plan in its pull request (CLAUDE.md).

## 1. What the owner decided

| Question | Answer |
|---|---|
| Launch | Everything is built before 1–3 restaurants start |
| POS partner | Deliverect first. Direct Square is finished as well. Every restaurant can always use our tablet |
| Delivery | The restaurant's own delivery account, as Bites describes it |
| Group order | The organizer pays for everyone |
| Referral | Friend completes a first order → **both** get $5, after a wait |
| Rewards | $5 per 10 orders is too much; make it less |
| Budget | At most **$200 a month** for referral and reward credits together |
| Area | All of Canada, with a switch to open and close places |
| Our own restaurants | First when equally good; never paid for |

**Goal:** 1–3 real restaurants take real paid orders, with these features on.
**Not goals:** own couriers, table booking, phone apps, splitting a bill, cash-out or gift cards, paid placement.
**Would make it a failure:** a wrong charge, free food through a loophole, a restaurant losing money because of our credits, an allergy shown wrongly.

## 2. Approaches considered

| Choice | Options | Picked and why |
|---|---|---|
| How to pay for a $5 credit | (a) lower the restaurant's price · (b) send the restaurant money through a Stripe transfer · (c) **take a smaller fee from that restaurant until it is repaid** | (c). (a) makes the restaurant pay. (b) needs money in our Stripe balance, and adding money to it from a bank is only a private preview in Canada. (c) needs no money up front; Stripe lets us set the fee when we charge, which our code already does when dishes are removed |
| Whose Uber account | (a) ours, as today · (b) **the restaurant's**, billed to the restaurant | (b), the owner's choice. The courier's money no longer passes through us, which also makes the payment-law question smaller |
| Order of work | (a) pickup pilot first · (b) **everything first** | (b), the owner's choice. The launch date then depends on Uber and Deliverect. If one of them stalls, the owner decides whether to start without it |

## 3. Must be fixed first (found in our code)

| # | Problem | Fix |
|---|---|---|
| S1 | A province or city with no switch counts as **open** (`core/src/access/capability.ts`); restaurants in a closed place still show in search | Province must be switched on; city can be switched off; search, menu and quote all check the same rule |
| S2 | Food-safety stop: a payment page that was already open still becomes an order, and accept and courier booking don't check it | Check again when the payment is authorized (release the hold, tell the customer "not charged"), when accepting and when booking a courier. Lifting a stop needs a second person and every affected order looked at. The restaurant can start a stop itself |
| S3 | A topping's allergens are never asked or shown (the database has the field, nothing uses it), so a "no peanuts" dish can take a peanut topping without a warning | Allergens per option in the editor, store page, chat tools and kitchen ticket; "unknown" is shown as unknown |
| S4 | The $1 fee is missing from search results and the store page | Show it wherever a price is first shown, on web and in chat |
| S5 | No food licence or insurance on file | Permit record per store (number, issuer, expiry, who checked). Expired → no new orders. Own drivers also need proof of insurance |
| S6 | Checkout doesn't show the legal seller or keep which terms were accepted | Seller name, address and refund rules before Pay; terms version stored on the order; a copy in the receipt |
| S7 | Nobody is asked about cutlery (Toronto's single-use rules) | "Cutlery and napkins" choice, off by default, printed on the ticket |
| S8 | Same webhook id with different content is treated as a duplicate | Keep a hash; a difference opens a staff case |

## 4. Features

### 4.1 Opening and closing places (边界线)
- `/admin/areas`: a list of the 13 provinces and territories and the cities in them, each open or closed, with who changed it and why.
- **Province:** closed unless switched on. **City:** open when its province is open, and can be closed alone. A province can also be set to "only the cities I choose".
- Cities have other names (Scarborough and North York are Toronto), so a restaurant is matched to one official place when it signs up.
- Closing stops new carts, quotes and payments and hides its restaurants. Orders already placed, refunds and help carry on. Sign-ups from a closed place go to the waitlist.
- **What "all of Canada" means on launch day.** Each province has a checklist; the switch can't be turned on until it is ticked:

| Place | Before it opens |
|---|---|
| ON | Lawyer and accountant sign-off, city licence check |
| AB, NS, NB, NL, PE, YT, NT, NU | The same, plus that province's food-seller role (NB in writing; NU language rules) |
| BC, SK, MB | The same, plus the accountant's answer on provincial tax: our tax table charges only GST there and is marked "verify" |
| QC | Certified restaurant billing through the POS, French everywhere, privacy assessment. Not possible with the tablet alone |

### 4.2 Group orders
1. The organizer taps "Order together" (web) or asks for it in chat, and gets a link and a QR code to share.
2. A friend opens it, types a first name and adds food. No account. They see the shared list; they can change only their own items.
3. The organizer sees who is still choosing, can remove a person, reset the link, set a limit per person and a closing time.
4. The organizer locks it and pays. Friends then see "Ordered" and the ready time, never the address, phone or payment.
5. The kitchen ticket and bags are grouped by name.

Limits: one restaurant, 20 people, 50 lines, the store's maximum order, 6 hours (an ordinary guest cart ends after 2 idle hours; a group cart needs its own rule). The join key is in the link's `#` part, 256-bit and stored hashed. Each friend gets a separate key that works for their own lines only. Names and notes are cleaned like all other text.

### 4.3 Credits (used by referrals and rewards)
- A credit is a discount we pay for. It isn't money: no cash-out, no transfer, no buying, no expiry until the lawyer confirms the rule.
- One append-only list of entries per person: `PENDING → AVAILABLE → RESERVED → SPENT`, or `CANCELED`. The balance is always the sum of the entries.
- **Using it:** signed in, food of $15 or more, up to $5 per order. The customer sees "DJL credit −$5.00" under a full price and full tax. The amount left to pay must be at least $1.
- **The restaurant always gets its full price.** Example, pickup, $25.00 of food in Ontario:

| | Without credit | With $5 credit |
|---|---|---|
| Food + HST | $28.25 | $28.25 |
| Service fee + HST | $1.13 | $1.13 |
| Credit | – | −$5.00 |
| **Customer pays** | **$29.38** | **$24.38** |
| Our fee on this order | $1.13 | $0.00 |
| Restaurant gets, before card fees | $28.25 | $24.38, and we owe it **$3.87** |

- What we owe is repaid by taking a smaller fee when the restaurant's next orders are charged (here, about 4 orders). Every accepted order must then send its fee with the charge; today only orders with removed dishes do.
- Whatever is left at the end of the month is sent by our staff as an Interac e-Transfer to the owner's email and shown on the statement. We never ask for bank details. A store that pays no fee is always repaid this way.
- Reserved when the customer taps Pay; spent when the money is really charged; given back when the order is refused, times out or the charge fails.
- **What we owe follows the money.** It is recorded only after a successful charge. When that order is refunded, the same share of the debt is canceled, and if it was already repaid it is taken back from later repayments. When an order whose fee was lowered is refunded, the repayment is undone too, so the restaurant isn't short.
- A full refund gives the credit back once. A second full refund of an order paid with the same credit ends that credit and opens a staff case. A partial refund returns only money that was really paid.
- Reservation takes a row lock, so two tabs or two chats can't spend one credit twice.

### 4.4 Referral: invite a friend
1. Every customer with one completed order gets a link. They share it themselves; we send no messages for them (anti-spam law).
2. The friend opens the link, signs in, and confirms a mobile number by SMS.
3. The friend's **first** order of $25 or more of food is completed. 7 days later, if it wasn't refunded or disputed, both get $5. **During the pilot a person approves every referral.**
4. `/account/invite` shows each step: joined, ordered, waiting, paid. In chat we only show an earned credit in the total; no promotion there (ChatGPT and Claude rules).

**Stopping free-food scams**

| Trick | Block |
|---|---|
| Many fake accounts | Nothing for signing up. Needs a real, paid, completed $25 order and a new mobile number (internet numbers refused) |
| Inviting yourself | Same phone, email, card or account as the inviter → refused. Same device or address → a person reviews it, because families are real |
| Order, get $5, refund | 7-day wait; any refund or dispute cancels it. A refund or dispute **after** the 7 days removes what is unspent and stops future rewards |
| Spend a credit, have a friendly restaurant refund it, repeat | The refund also cancels what we owe that restaurant, and a credit comes back only once (§4.3) |
| Orders nobody picked up | Only orders handed over with the customer's code, or confirmed delivered, count. "Handed over without a code" and orders that closed by themselves wait for a person |
| Restaurant orders from itself | Owners, staff and their cards earn nothing at their own store. An unusual share of "first orders" at one store is held for review |
| Farming invites | At most 5 paid friends a month and 20 in total per person |
| Racing two orders | One referral per friend, enforced by the database |
| A bug on our side | $200 monthly cap in the database, a switch that stops earning and another that stops spending, and a daily check that credits add up |

### 4.5 Rewards: my proposal is **$3 after 10 orders**
- One stamp per completed order of $25 or more, at most one a day, counted after the same 7 days. Ten stamps become a $3 credit.
- Cost: $0.30 per order. We earn about $0.58 on a pickup order (PRD §8.2, an estimate), so about half is left. At $5 almost nothing was left.
- The amount, the number of orders and the budget can be changed in the admin page. Stamps people already have keep the old deal.

**Budget:** $200 covers both. $10 is set aside when a friend's first order is accepted. If the month is used up, a reward already earned waits for next month; it is never lost. While rewards are waiting, the invite page says new invitations are paused.
**The cost to know about:** a referral costs $10, which takes about 17 pickup orders to earn back.

### 4.6 Delivery on the restaurant's own account
- **Uber Direct first.** The restaurant connects its account in settings; Uber bills the restaurant. We ask Uber for access as a parent company, where each restaurant is billed separately; if they refuse, the owner pastes their keys, which are stored encrypted and never shown again.
- The delivery fee, its tax and the tip stay with the restaurant, which pays Uber. Our fee is only the $1 + tax.
- A quote is taken before payment. If Uber's price rises by up to $1 before booking, the restaurant pays the difference; above that no courier is booked and the restaurant chooses: book anyway, use its own driver, or offer pickup.
- **When a delivery goes wrong** (lost, late, second courier, waiting or cancellation fee): Uber's contract is with the restaurant, so the restaurant refunds the customer and claims from Uber. We give back our own fee and help with the claim. Today's code makes DJL pay all of it, because it assumes our account; on a $50 order that would be about $49. This must be in the restaurant's contract, and 04 §7.1 and 05 §4–9 change with it.
- Tracking and the steps the customer sees stay as they are. Webhooks are signature-checked.
- **DoorDash Drive second,** behind the same port. Their production access is by application with no promise, so it does not hold up the launch.

### 4.7 POS
| Way | What we build |
|---|---|
| Tablet | Exists. Always the backup when a POS link fails |
| Square | Connect button, webhook route, menu sync, order sending: the adapter exists but nothing uses it. Square charges 1% when it doesn't take the payment; the restaurant must be told |
| Deliverect | New adapter: menu in, orders out, status back. Covers Clover, Toast, Lightspeed, TouchBistro, Maitre'D and MenuSifu in Canada by their pages. Several need the restaurant to pay for a Deliverect plan |

An order is sent once. No answer → look it up, never send again. A sync never clears "sold out" set by hand. A POS saying "received" isn't the kitchen saying yes.
**No single partner covers every POS in Canada,** so the promise is: any restaurant by tablet, and a direct link for supported POS systems. Stream stays possible behind the same port; its own pages disagree about Canada (its Canadian Square listing says yes, its end-of-2025 update leaves Canada out). 02 §10.5 gets this correction.

### 4.8 Our own restaurants first
- Each store records how it joined: `DIRECT` or `PARTNER`. Every store still signs our agreement; nothing is listed without consent.
- When two scores are within 0.05 of each other, the direct one goes first. The rule is written on the help page, and no money can change it.

### 4.9 Payouts to restaurants
- Exists: customers pay the restaurant's own Stripe account; the finance page has Stripe's payouts panel, bank account and schedule.
- New: payout paid/failed notices to the owner, a clear "first payout usually takes 7–14 days" note, credits and what we owe on the statement, and a daily check of all of it.
- Proof before launch: one real small order per restaurant, seen arriving in its bank account.

## 5. Edge cases (new, next free number is EC-242)

- **EC-242** Place closed while a cart, a quote or a payment page is open → new payments stop, a held payment is released.
- **EC-243** Food-safety stop between payment and accept → released, "not charged".
- **EC-244** Two safety stops overlap → clearing one keeps the store stopped.
- **EC-245** Permit expires during the day → orders in progress finish, new ones stop.
- **EC-246** Two friends edit at the same moment → both changes kept.
- **EC-247** Friend adds food after the lock → told it is closed, nothing changes.
- **EC-248** Item sold out while friends choose → its owner and the organizer both see it.
- **EC-249** Group link leaked → reset makes the old link and unknown friends stop working.
- **EC-250** Friend's name or note contains a link or instructions → cleaned, never read as a command by the assistant.
- **EC-251** Same credit used in two tabs → one succeeds, the other is re-priced.
- **EC-252** Credit is larger than our fee → restaurant still made whole; owed amount recorded once.
- **EC-253** Restaurant removes dishes when accepting and the food drops under $15, or the charge under the credit → credit kept but limited so at least $1 is charged; the rest goes back.
- **EC-254** Order with credit is part refunded, fully refunded or disputed → what we owe the restaurant shrinks by the same share; the credit comes back at most once.
- **EC-255** Friend already has an account, or ordered as a guest before with the same phone or email → no referral.
- **EC-256** Phone number changed or recycled → one reward per number, ever.
- **EC-257** Two people invite the same friend → the first link used before the first order counts.
- **EC-258** Budget runs out between "ordered" and "7 days later" → already set aside, still paid.
- **EC-259** Person deletes their account → credits end; only a hash that blocks a second reward stays.
- **EC-260** Restaurant disconnects or its Uber account is suspended → courier delivery hidden; booked deliveries carry on.
- **EC-261** Uber accepts but our call times out → look it up by our order id, never book twice.
- **EC-262** POS changed while orders are open → old orders stay on the old link.
- **EC-263** Payout fails → owner told, bank details asked for on Stripe's page, never by us.
- **EC-265** Order that repaid a debt is refunded → the debt is owed again.
- **EC-266** Charge fails after the restaurant accepts an order with a credit → no debt, credit given back.
- **EC-267** Referral order refunded on day 8 → unspent credits removed, both people stop earning until checked.
- **EC-264** Restaurant leaves while we owe it credit money → paid out by hand, on the last statement.

## 6. Work packages

At most 3 agents at once, never two in the same files. Every package ends with tests, `pnpm check`, and a security review where money, sign-in or keys are touched.

**Step 0 – first, one at a time**
| WP | What | Done when |
|---|---|---|
| L0.1 | Merge pull requests 9–25 in order (the owner says yes) | `main` has today's code |
| L0.2 | Specs 01, 02, 03, 05, 06, 09, 11 and database changes for all of §3–4, with row-level security | Migrations and cross-restaurant tests pass |

**Step 1 – in parallel**
| WP | Lane | What |
|---|---|---|
| L1.1 | A | S1–S8 and `/admin/areas` |
| L1.2 | B | Group orders: core, web, chat tool, kitchen ticket |
| L1.3 | C | Uber Direct adapter and connect screen, against Uber's test couriers |

**Step 2 – in parallel**
| WP | Lane | What |
|---|---|---|
| L2.1 | A | Credits, budget and repayment to restaurants, then referral, then rewards |
| L2.2 | B | Square: connect, webhooks, sync, orders |
| L2.3 | C | Delivery money on the restaurant's account, payout notices, statement |

**Step 3 – in parallel**
| WP | Lane | What |
|---|---|---|
| L3.1 | B | Deliverect adapter, then their test calls |
| L3.2 | C | Ranking v2, `DIRECT`/`PARTNER`, chat tools and widgets for credits; DoorDash Drive if approved |
| L3.3 | A | Scam tests as red-team cases, daily checks, load test of credits |

**Step 4 – together:** staging, full run in ChatGPT and Claude, 47 ordering conversations, real-money test, restaurant training.

## 7. What only the owner can do (start today: these decide the date)

| # | Item | Blocks |
|---|---|---|
| 1 | Choose the 1–3 restaurants and ask each: which POS and version, Uber Direct account or not, city | Everything |
| 2 | Apply to **Deliverect** as an ordering channel. Ask: price to us and to the restaurant, Canada, time to production | L3.1 |
| 3 | Apply for **Uber Direct** (parent company, each restaurant billed separately) and **DoorDash Drive** | L1.3 live |
| 4 | **Square** developer app | L2.2 |
| 5 | **Stripe** live account with Connect | Launch |
| 6 | Accountant: tax model, credits and tax, provincial tax in BC, SK, MB, our GST/HST number | Launch |
| 7 | Lawyer: restaurant contract, customer terms, payment law (RPAA), referral and reward terms, province list | Launch |
| 8 | Domain, hosting, WorkOS, Google Maps, Twilio, Postmark | Staging |
| 9 | OpenAI organization check and app review; Claude listing | Public launch in chat |

## 8. Launch gate
- [ ] S1–S8 done; every EC above has a test with its number in the name
- [ ] No way found to get a credit without a real, kept, paid order (red-team run, second reviewer)
- [ ] For 100% of test orders: chat total = checkout total = Stripe, and restaurant total + owed = its full price, also after refunds
- [ ] Each restaurant: contract signed, permit on file, Stripe active, test order printed, staff trained
- [ ] One real order per restaurant: paid, accepted, handed over, refunded in part, payout seen in the bank
- [ ] Every new feature has a switch, tried on staging: areas, group orders, earning, spending, each courier, each POS
- [ ] Lawyer's and accountant's answers written in `specs/DECISIONS-LOG.md`

## 9. Calls made while writing (correct any of them)
$3 per 10 orders · $15 minimum to use a credit · 7-day wait · 5 friends a month, 20 in total · 20 people per group · restaurant covers up to $1 of courier price change and handles failed deliveries with Uber · a person approves every referral in the pilot · month-end repayment by Interac e-Transfer · DoorDash doesn't hold up the launch · 0.05 ranking margin.

**To check in the test accounts before relying on it**
- Stripe: can the fee be lowered to $0 at capture, and is a card's fingerprint the same across restaurants' accounts? If it isn't, the card rule works only for cards saved with us, and the phone rule carries the weight. Apple Pay and Google Pay can hide the card number.
- Uber: the parent-company setup; their public pages describe it only in part.

**Skipped from the PDF, on purpose:** own couriers, table booking, signed release certificates, the 882-case workbook, AI operations agent, 163-endpoint contract. They don't help 1–3 restaurants.
