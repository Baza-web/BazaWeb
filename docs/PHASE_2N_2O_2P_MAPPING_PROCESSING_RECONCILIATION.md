# Phases 2N–2P — Sell Anything ERP Integration Controls

## Phase 2N — Business mapping
- `SellAnythingIntegrationConfig` is one-to-one with the destination ERP Business.
- Mapping contains branch, active system staff identity, event-type permissions and debit/credit account IDs.
- Platform-superadmin-only API reads available branches, staff and accounts from the selected tenant.
- Save validates that branch, staff and accounts belong to the selected business and are active.
- The mapping UI is linked from Platform Admin.
- Enabling a mapping does not activate journal posting.

## Phase 2O — Dry-run event processor
- Platform-superadmin-only validation endpoint.
- Validates mapping, event-type permission, active branch, active system staff and active accounts.
- Produces a balanced debit/credit preview from integer LKR minor units.
- Stores VALIDATED or REJECTED, attempt count, last attempt time and safe error codes.
- Journal posting is explicitly refused by the endpoint. No ledger rows are created.

## Phase 2P — Controlled retry and reconciliation foundation
- Rejected events can be returned to RECEIVED by an administrator.
- Retry limit: five attempts.
- Every retry must be followed by a fresh dry-run validation.
- Reconciliation tracking fields are present; all events remain PENDING until a real journal posting and independent settlement reconciliation exist.
- No screen or endpoint can mark a receipt as financially reconciled merely because a dry-run succeeded.

## Database migrations
- `20261227190000_sell_anything_event_inbox`: event inbox.
- `20261227200000_sell_anything_integration_config`: mapping configuration.
- `20261227210000_sell_anything_event_controls`: retry and reconciliation metadata.

## Deployment gates
1. Generate Prisma client from the updated schema.
2. Apply migrations to an isolated staging database after a backup.
3. Configure `SELL_ANYTHING_SHARED_SECRET`, `SELL_ANYTHING_BUSINESS_MAPPING_KEY`, and `SELL_ANYTHING_ERP_BUSINESS_SLUG` in the ERP server environment.
4. Provision a dedicated Sell Anything ERP business, branch and active system staff identity.
5. Configure and review event account mappings.
6. Test signature/replay, duplicate, payload conflict, cross-tenant IDs, disabled mapping, inactive accounts, amount validation, retry cap and concurrency.
7. Only after accountant sign-off and explicit owner approval should a later phase implement journal posting.

## Not implemented / intentionally disabled
- Automated event dispatch/retry from Sell Anything outbox.
- Real payment provider settlement verification.
- Automatic journal creation.
- Automated settlement reconciliation against provider payout statements.
- Production migration or deployment.
