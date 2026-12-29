# MERSAL — Supabase cutover status (2026-12-28)

## Target backend
- Supabase project: `mersal-v4-production`
- Project ref: `lweprsuyfnxtqkotzjmp`
- URL: `https://lweprsuyfnxtqkotzjmp.supabase.co`
- Region: `eu-central-1`
- The existing database was inspected and is `ACTIVE_HEALTHY`.
- Existing Supabase schema contains 32 public tables; all inspected public tables have RLS enabled. The 15 delivery zones and global platform settings are present.

## Work in this package
- Added `@supabase/supabase-js` dependency declaration.
- Added `src/lib/supabase.ts` with publishable-key-only browser client configuration.
- Added `src/services/supabaseAuth.ts` phone normalization, phone/password sign-in and citizen signup helpers. Phone normalization is validated for Palestinian `059` and `056` numbers.
- Added `src/services/supabaseCitizenData.ts` as a typed mapping/query layer for merchants, products, citizen orders, and unread support conversations using the current database column names.
- Added `.env.example` separating browser-safe Supabase settings from server-only secrets.

## Important cutover boundary
This package is **not yet a production migration**. The existing application still imports Firebase Auth/Firestore in its shared auth context, registration/login pages, service layer, captain, merchant, admin, and financial flows. The Supabase helpers are not connected to the active app flow. The citizen page was intentionally left unchanged rather than connecting Supabase queries while Firebase is still the identity provider; doing so would send unauthenticated/incorrect-identity requests and be blocked by RLS.

## Still required before production
1. Move all four portal authentication flows to Supabase Auth and validate the project's phone/password settings.
2. Replace Firebase data access in the shared service layer and all four portals, mapping every legacy field to the actual Supabase schema.
3. Rebuild and test order creation, dispatch, cancellation, delivery confirmation, wallet ledger, top-ups, withdrawals, and audit logging against database RPCs and RLS.
4. Implement server-side LeadersMS integration. No documented payout/disbursement endpoint has yet been verified; automatic withdrawal must remain disabled until LeadersMS supplies and confirms that API.
5. Add and deploy Edge Functions, configure secrets in the server environment, and verify webhook signatures/idempotency.
6. Split the project into four independent Git repositories, connect them to Vercel, configure environment variables, and verify production deployments.

No Firebase or Supabase project was deleted. No user or transaction data was migrated or removed. No service-role key or LeadersMS credentials are included.

## Verification
- Supabase project status and live schema were queried successfully on 2026-12-28.
- `npm install --ignore-scripts --no-audit --no-fund` timed out in the build environment; dependencies were not installed, so TypeScript/build/lint have not been verified.
