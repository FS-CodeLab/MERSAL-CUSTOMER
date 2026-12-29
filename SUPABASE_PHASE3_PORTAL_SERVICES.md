# MERSAL – Phase 3 portal service layer

This phase adds Supabase-backed, authenticated data operations for the four role areas without silently switching the currently Firebase-backed UI.

## Added
- Current authenticated profile and wallet reads.
- Role-scoped order reads (citizen, captain, merchant owner).
- Merchant-owned business lookup and product create/update.
- Captain availability update guarded by approved captain role.
- Captain and merchant applications.
- Realtime own-wallet and own-notification subscriptions.

## Security boundaries
- All calls use the Supabase client session and rely on database RLS.
- No service-role key or payment credentials are shipped to the browser.
- No client-side admin role assignment or privileged financial ledger write is provided.
- The UI remains on its existing Firebase Auth context until a complete auth/portal cutover is implemented; this prevents mixing Firebase UIDs with Supabase UUIDs.

## Not production-complete
This is a service layer, not a completed UI migration. Existing portals still contain Firebase imports and must be migrated with end-to-end tests before Firebase can be removed. LeadersMS payout remains blocked until the provider supplies an official outbound payout API and credentials are configured server-side.
