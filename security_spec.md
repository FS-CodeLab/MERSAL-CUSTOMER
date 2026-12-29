# MERSAL Logistics 2027 — Security Specification

## 1. Data Invariants
1. No user may self-assign `admin`, `captain`, or `merchant` role on profile creation or update.
2. Only verified administrator accounts (`fras57112@gmail.com` with `email_verified == true` or documents in `/admins/{uid}`) may approve captains/merchants, ban phones, modify platform settings/zones, reverse settlements, or edit RBAC docs.
3. Wallet ledger entries (`wallet_transactions`) and `audit_logs` are strictly append-only (no client update or delete).
4. Order settlements (`order_settlements/{orderId}`) use `orderId` as document ID and are create-only to guarantee single settlement execution.
5. Every `allow list` query enforces `resource.data` ownership/role filtering or admin verification.
6. Every document ID passes `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Self-assign admin on profile create: `{ uid: "attacker", role: "admin", email: "attacker@example.com" }` -> DENIED
2. Privilege escalation on profile update: `{ role: "admin" }` -> DENIED
3. Spoofed admin email with `email_verified: false` -> DENIED
4. Shadow field injection on order create: `{ ..., isPaidByServer: true }` -> DENIED
5. Negative balance wallet creation: `{ ownerId: "u1", balance: -500 }` -> DENIED
6. Modifying immutable `wallet_transactions` entry -> DENIED
7. Deleting an `audit_logs` entry -> DENIED
8. Reading another user's private `profiles` doc -> DENIED
9. Accepting a dispatch offer belonging to a different captain -> DENIED
10. Overwriting an existing `order_settlements/{orderId}` record -> DENIED
11. Injecting oversized string (> 2000 chars) or junk doc ID (`a`.repeat(300)) -> DENIED
12. Unauthenticated write to any collection -> DENIED
