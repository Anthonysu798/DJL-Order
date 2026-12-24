# Paying from a chat with a saved card: turning it on (06 §5.9b, 04 §9)

Off in production until every step for that app is done. Everything here was run in the Stripe sandbox on 2026-12-23.

## 1. Stripe keys
Two restricted keys. "Account" is ours, "Connected" is the restaurants'. Anything not listed stays *None*.

| Permission | `STRIPE_RK_API` (api, mcp) | `STRIPE_RK_WORKER` (worker) |
|---|---|---|
| Accounts v2 | Account Read, Connected Read | Account Read, Connected Read |
| Account Sessions | Account Write | – |
| Merchant Configuration | Account Write, Connected Write | Account Read, Connected Read |
| Checkout Sessions | Connected Write | Connected Write |
| **Customers** | Account Write | Account Write |
| **Setup Intents** | Account Write | – |
| **Payment Methods** | – (comes with Customers) | Account Write, Connected Write |
| Payment Intents | – | Connected Write |
| Charges and Refunds | – | **Account Read** (daily fee check), Connected Write |
| Application Fees | – | Account Write |
| Payment Disputes | – | Connected Read |
| Payment Method Domains | – | Connected Write |

Bold: needed for saved cards. A missing one shows as "Cards can't be saved right now" on the page, or `saved_pay.not_sent` in the worker's log.

In the live account also: turn on Radar, with a rule for card setups, and choose the payment methods offered at checkout (Klarna and Link are
offered while they are on there).

## 2. People can connect their account
The sign-in service (WorkOS) is set in `OAUTH_*`, and its tokens carry the scope `payments:use_saved`.

## 3. One app at a time
1. Connect the app with a staff account, save a card on `/account/payment-methods`, and ask for a total. There is no Pay button yet.
2. The mcp log then has one line: `saved_pay.app_not_listed: CLAUDE client_id=…`. Compare the id with the app's entry in the sign-in
   service: the app must be the real one. Any program can call itself Claude in its User-Agent; the id cannot be made up.
3. Put the id in `SAVED_PAY_CLAUDE_CLIENT_IDS` or `SAVED_PAY_CHATGPT_CLIENT_IDS` (comma-separated) and restart mcp.
4. At `/admin/switches` turn on "Saved cards in chats", then the app's own switch.

**ChatGPT:** only with OpenAI's written yes. Their submission rules ask for checkout on our site.

## 4. Try it before customers do
| Try | Expect |
|---|---|
| Pay, tapping twice | One order, one hold |
| Restaurant accepts, refunds a dish | Charged, then that part returned |
| Restaurant refuses, or doesn't answer in time | The hold is released |
| A total from more than 10 minutes ago | "This total ran out", nothing charged |
| The fourth payment in 24 hours, or an order over $150 | The payment link instead |

In the sandbox, test cards: 4242… works; 0002 is refused when saved; 3220 asks for the bank and is not saved; 0341 is saved and declined when it pays.

## Turning it off
"Saved cards in chats" stops new payments on the next request, and payments already tapped but not sent. Orders go on with the payment link.
Payments without a clear answer from Stripe open a `PAYMENT_UNKNOWN` case for staff after 10 minutes.
