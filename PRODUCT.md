# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Counter staff** at independent Canadian restaurants (pilot: Toronto), running live orders on a landscape tablet at the pass during service: accept, mark ready, verify pickup codes. Hands busy, glancing from a metre away.
- **Owners and managers** on a laptop between services: onboarding, menu, hours, pause/busy, team, finance.
- Many pilot restaurants are Chinese-Canadian; the dashboard ships in en-CA and zh-Hans, with fr-CA keys (Quebec later).
- Confirmed 2026-12-20: tablet first, laptop second.

## Product Purpose
DJL Order is a Canadian, AI-agent-first restaurant ordering network. Diners order by talking to ChatGPT, Claude or any MCP assistant (or on the web), pay the restaurant directly, and pick up or get courier delivery. The merchant dashboard is where restaurants receive and run those orders and keep their store, menu and hours true, because agents read them live. Success: no missed orders, accept time under a minute, a menu that is always accurate.

## Positioning
Menu prices equal in-store prices, 0% commission, one flat CAD $1 service fee per order paid by the diner; the restaurant is the merchant of record (Stripe direct charges) and keeps its customer. Orders arrive from AI assistants, which no Canadian marketplace offers as of 2026-12-20.

## Operating Context
- Order board on a tablet in a loud kitchen; new orders must be impossible to miss; accept or reject within a timer; capture happens on accept.
- Orders carry a channel (ChatGPT, Claude, web), fulfilment (pickup or delivery), short code, promised time and allergy notes.
- Menu edits are drafts until published as a version; sold-out (86) is instant.
- Store states: setting up, in review, live, busy (+minutes), paused, offline.

## Capabilities and Constraints
- Stack fixed by AGENTS.md: Next.js App Router, Tailwind v4, Radix; every string through `packages/i18n`; WCAG 2.2 AA, 44 px targets; money shown only as server-computed values.
- Requested 2026-12-20: shadcn/ui-style components, motion in the manner of Aceternity UI (no flashy effects), Hugeicons stroke-rounded for every icon.
- Order figures on Today are sample data until M5; live order board arrives in M5; Stripe in M3.

## Brand Commitments
- Name: DJL Order (code name Maple). No logo asset yet.
- On 2026-12-23 the owner asked for a bolder look: mixed gradients, micro-interactions, page and scroll motion, rich charts, red and green messages that stack. This replaces the earlier wish for no effects. Later that day they limited gradients to the dashboard: the whole customer site is plain, professional and modern, close to the feel of Uber, light only, with black buttons and no orange ones. See "Service light" in docs/DESIGN.md.
- Must not feel like: a generic shadcn/Vercel template, a toy, or decoration that hides the work.

## Evidence on Hand
- No customers, testimonials or metrics yet. Seed data only (Boba Lab King St, Toronto). Never invent claims; "0% commission" and "$1 flat fee" are sourced from PRD.md §1.

## Product Principles
1. Never miss an order: urgency is loud only where an order waits.
2. What agents see is what the store says: edits show their effect before publish.
3. Honest numbers: sample data is labelled, money is never recomputed in the UI.
4. Two languages are first-class: every layout holds in Chinese as well as English.

## Accessibility & Inclusion
WCAG 2.2 AA; contrast at least 4.5:1; 44 px targets; reduced motion goes straight to the result; status never by colour alone.
