# Baza Group — SaaS Ecosystem Preview Registry

This folder is the Baza ERP reference index for ecosystem products being developed and previewed. It is an internal register, not a public customer catalogue.

## Sell Anything — Business & Services Marketplace
- Preview hostname: https://sell-anything-7lfjav0pt-ceylon-tea.vercel.app
- Project: https://github.com/Baza-web/Sell-Anything
- Business login: Sell Anything account sign-in, with tenant-scoped business workspaces.
- Purpose: products, services, events, bookings, jobs, business pages, creative requests and marketplace discovery.
- Current phase: 3L — service catalogue, 3-tier packages, galleries and booking preferences.\n- Phase 2L cross-project addition: AI Jewellery Consultant at `/jewellery-consultant`, with voice-note transcription, photo-based design intake, generated concepts and private customer approval links.\n- Phase 2M/2N WhatsApp addition: signed WhatsApp text/image/voice-note intake, ERP-owned AI sales conversations with Sinhala/Singlish support, human handoff, secure approved-costing quotations and customer acceptance.\n- Baza ERP integration: HMAC-signed consultation and WhatsApp events; ERP owns pricing, quote records and order confirmation. Separate databases and deployments remain isolated.\n- Code PRs: [Sell Anything PR #4](https://github.com/Baza-web/Sell-Anything/pull/4) and [Baza ERP PR #37](https://github.com/Baza-web/BazaWeb/pull/37). Both are draft/unmerged; feature is not live.
- Deployment status: BUILDING at last check; do not mark live until READY and smoke-tested.
- Payments: Shopify and PayHere remain planned/off until credentials and payment flows are approved.

## Human Studio / Content Engine
- Workspace: https://youtube.baza-boutique.com
- Repository: https://github.com/Baza-web/YouTubeAutomation
- Role: shared creative production and publishing workspace for approved content requests from Sell Anything business tenants.
- Integration status: planned handoff contract; do not claim connected or publish automatically until authenticated API, tenant routing, media transfer, callbacks and approvals are implemented and tested.

## Aura Lab — AI Assistance
- Website: https://aura.baza-boutique.com
- Role: a Baza ecosystem business/service provider offering AI assistance to marketplace businesses.
- Marketplace treatment: business profile and service catalogue entry, not the Sell Anything platform itself.
- Listing status: profile/catalogue setup required before public launch.

## Governance
- Keep each SaaS product's repository, deployment, environment, database and tenant boundaries explicit.
- Preview links are not production URLs.
- No production deploy, database migration, paid subscription, payment activation or social publishing is authorized by this registry.
- Update this index when preview URLs or phase states change.
