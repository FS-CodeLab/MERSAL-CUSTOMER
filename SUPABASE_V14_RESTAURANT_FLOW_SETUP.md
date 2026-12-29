# MERSAL V14 — Restaurant Order Flow & Release Gate

## Order lifecycle
1. Citizen chooses an approved restaurant, adds available menu products, and submits the order.
2. Supabase creates the order as `awaiting_merchant`; no captain offer is created at this stage.
3. The restaurant owner accepts the order from the merchant portal.
4. `accept_restaurant_order` atomically changes the order to `offered` (or `searching_captain` when no eligible captain is online; a database trigger offers the waiting order when a matching approved captain later comes online) and creates offers only for approved, available captains whose approved zone list includes the order zone.
5. A captain accepts through the existing `accept_order` RPC, then advances pickup and in-transit states.
6. Captain delivery confirmation closes the order in the final `completed` state. The delivery note and status history are retained.
7. Citizen cancellation is permitted only before the captain starts pickup; pending offers are superseded.

## Database migration
Apply `supabase/migrations/20261229110000_restaurant_order_flow_and_audit.sql` to the existing `mersal-v4-production` project after reviewing it. It is additive/non-destructive: it creates `order_items`, replaces workflow RPC definitions, extends the order status constraint, and adds audit triggers. It does not delete existing orders, users, wallets, or transactions.

## Mandatory update
The app version is `14.0.0`. `ForceUpdateGate` checks `/version.json` on launch, every 60 seconds, and when the app returns online/visible. When a different version is published, the app blocks use until the user reloads into the new version. Keep `CURRENT_VERSION` in `src/components/ForceUpdateGate.tsx`, `package.json`, and `public/version.json` in sync on each release.

## Audit trail
Database triggers append audit events for orders, wallets, wallet transactions, top-ups, withdrawals, profiles, merchants, and merchant products. Sensitive contact and credential fields are excluded from the trigger payload. Authenticated clients cannot insert, update, or delete audit rows; admins can read them through the admin dashboard.

## Verification
Run `npm run test:flow` for static workflow assertions, then `npm install`, `npm run lint`, and `npm run build` in CI/Vercel. End-to-end role tests still require real citizen, merchant, captain, and admin accounts.
