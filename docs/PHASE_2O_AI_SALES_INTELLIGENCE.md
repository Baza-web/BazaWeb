# Phase 2O — AI Sales Performance, Follow-up & Revenue Intelligence Centre

## What is included
- Tenant-scoped management API at `GET /api/whatsapp-sales/intelligence`.
- Management dashboard at `/whatsapp-sales/intelligence`, linked from the WhatsApp Sales Centre.
- Monthly KPI cards for inbound WhatsApp enquiry events, non-cancelled orders, average order value and booked order value.
- Quote funnel metrics: quotations issued, accepted quotes, converted quotes, quote-to-order conversion rate and quoted value.
- Initial planning targets: 700 inbound enquiry events/month, 210 orders/month, LKR 25,000 AOV and LKR 5,250,000 booked order value/month.
- Priority follow-up queue for human handoffs and conversations where the customer has not received a reply after their latest inbound message for more than 24 hours.
- A transparent heuristic lead-priority score based on conversation activity, purchase-intent terms, recency and human handoff. The score is a triage aid, not a prediction of customer intent or probability of purchase.
- Existing tenant and role checks are applied; no cross-business data is exposed.

## Follow-up safety
- The queue is advisory and staff-operated. No automated WhatsApp follow-up or broadcast is sent.
- Staff must confirm customer opt-in and comply with Meta's customer service window and approved template requirements before initiating an outbound message.
- No message cadence, discount offer or AI-generated sales promise is automatically triggered.

## Metric definitions
- Enquiries: inbound WhatsApp webhook events received in the current calendar month; repeat messages count as events, not unique leads.
- Orders: non-cancelled ERP Orders created this month.
- Booked order value: sum of entered `Order.orderValue` for those orders. It is not cash collected, recognized accounting revenue or profit.
- AOV: booked order value divided by orders with a non-null orderValue.
- Quote conversion: converted quotes divided by all quotes created in the current month.
- Quoted value: sum of sent, accepted and converted quotes created this month; excludes drafts, declined and expired quotes.

## Files
- `src/app/api/whatsapp-sales/intelligence/route.ts`
- `src/app/(app)/whatsapp-sales/intelligence/page.tsx`
- `src/app/(app)/whatsapp-sales/page.tsx`

## Limitations / next steps
- No staff attribution or salesperson leaderboard yet; the current WhatsApp conversation model does not persist an assigned owner.
- No forecast model is claimed; dashboard reports observed actuals and target progress only.
- Targets are initial constants in the API and should become tenant-configurable in a later settings phase.
- No automatic reminders, Meta template sender, payment reconciliation, accounting revenue recognition or profit calculation is included.
- Prisma, TypeScript, lint, build, role tests and staging verification must pass before merge/deployment. No migration is required by this phase.
