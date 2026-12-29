# MERSAL — Phase 4 integration and verification

## Live Supabase project checked
- Project: `mersal-v4-production`
- Ref: `lweprsuyfnxtqkotzjmp`
- Status: `ACTIVE_HEALTHY`
- Public tables checked: 32; RLS enabled: 32.
- Live Auth users: 0; profile rows: 0; wallets: 1 (company wallet only).

## Security correction applied
The `orders_read_participants` SELECT policy contained an incorrect dispatch-offer relationship (`dispatch_offers.order_id = dispatch_offers.id`). It now correctly checks `dispatch_offers.order_id = orders.id` and still limits access to admins, the citizen, assigned captain, merchant owner, or captain with an offer. This was applied as migration `20261228092538_fix_order_read_dispatch_offer_link` and re-read from `pg_policies` successfully. The matching SQL is recorded under `supabase/migrations/`.

## Why the four portals are not switched in this phase
The uploaded app's `AuthContext`, both login pages, and portal data mutations still use Firebase Auth / Firestore. Supabase service modules are present but not yet the sole data source. Switching only authentication would create different Firebase and Supabase user IDs and break order, wallet, profile, and role relationships. The source folder has no `.env.local` / runtime Supabase publishable key, and the live project currently has no Auth users to use for end-to-end login tests.

## Remaining Supabase advisor findings
The post-migration Supabase checks completed and reported warnings (not a clean pass): 64 RLS initialization-plan performance findings, 6 callable SECURITY DEFINER functions, and 11 multiple-permissive-policy findings. The inspected financial/order SECURITY DEFINER routines contain caller/role checks (for example admin-only reversal and approved-captain-only order acceptance), but they still need dedicated authenticated negative-access tests before production sign-off. These warnings were not bulk-modified because changing broad policies or RPC grants without exercising the four real roles could break the platform or weaken intended workflows.

## Tests performed
- Project health: `ACTIVE_HEALTHY`.
- RLS: all 32 public tables have RLS enabled.
- Live user state: zero Auth users and zero profiles; no real-user login test can be performed yet.
- Order participant policy: corrected and verified by querying `pg_policies`.
- `scripts/verify-supabase-cutover.mjs`: static checks for current Supabase service foundations (not an end-to-end portal test).
- Build / TypeScript: not verified; dependency installation previously timed out and `node_modules` is absent.

## Required before full cutover
1. Configure the project Auth provider for phone/password and confirm the intended signup-confirmation policy.
2. Provide the public Supabase URL and publishable key as Vercel environment variables for each portal. Never place service-role or payment credentials in a `VITE_` variable.
3. Implement one Supabase Auth context and map the real Supabase profile/wallet model into portal view models.
4. Replace Firebase reads and writes in all four portals, including order creation/dispatch, merchant catalog, wallet top-ups/withdrawals, notifications, agreements, and admin operations.
5. Create or approve the first admin using the protected allowlist flow; do not grant admin through public signup metadata.
6. Run authenticated RLS tests with distinct citizen, captain, merchant, and admin accounts, including negative cross-account access tests.
7. Only after those pass, split the application into four deployable repositories and configure four Vercel projects.

No Firebase data was deleted or imported. No user accounts were created. No secrets were added to source control.
