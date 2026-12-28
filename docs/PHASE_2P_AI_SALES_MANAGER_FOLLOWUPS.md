# Phase 2P — AI Sales Manager, Staff Performance & Automated Follow-up Control Centre

## Implemented
- Assign WhatsApp conversations to an active Sales staff member within the same tenant.
- Persist assignment owner, assigning staff member and assignment timestamp.
- Team dashboard shows assigned/open conversations, conversations with a reply after latest inbound message, and human handoffs.
- Capture manager-verified WhatsApp opt-in evidence with verifier and timestamp on the conversation.
- Create customer follow-up drafts with optional scheduled time and registered WhatsApp template name.
- Follow-up drafts outside the 24-hour customer service window require a template name.
- Manager approval requires consent evidence and, where applicable, a template name.
- Managers can cancel open follow-up drafts.
- Tenant-scoped management API and UI at `/whatsapp-sales/management`.
- No follow-up is sent by this phase; approval is an internal workflow state only.

## Permissions
- Sales staff can create follow-up drafts.
- Owner/Admin/Manager can assign conversations, record/revoke consent verification, approve drafts and cancel follow-ups.
- Sales staff directory is filtered to active same-business staff with Sales as a primary or additional role.
- Existing tenant scoping and RBAC are applied.

## Data and migration
- Adds salesperson assignment and consent evidence fields to `WhatsAppSalesConversation`.
- Adds `WhatsAppFollowUp` with DRAFT / APPROVED / CANCELLED states.
- Migration: `20261228190000_whatsapp_sales_management`.

## Metric boundaries
- Staff figures are conversation workload/response activity counts, not closed-sale commission or attributed revenue.
- Quotes/orders are not retroactively attributed to a salesperson in this phase.
- No staff ranking by revenue or conversion is presented until attribution is explicitly captured at quote/order creation.

## Follow-up and compliance boundaries
- No WhatsApp message sender, background scheduler, template registration, delivery receipt or retry system is included.
- Staff must obtain and retain valid WhatsApp opt-in according to applicable requirements. The checkbox/manager record is an internal evidence flag, not proof that consent was lawfully obtained.
- Outside the 24-hour customer service window, a registered and approved template is required. This phase captures the template name but does not verify approval status with Meta.
- Approved drafts remain unsent; no hidden or automatic messaging occurs.
- The optional scheduledAt field is a proposed send time only, not a scheduled job.

## Verification
- Prisma schema and SQL migration have been committed but not applied.
- Prisma validation/generation, TypeScript, lint, production build, RBAC tests and staging checks remain outstanding.
- No production deployment or WhatsApp live send has occurred.
