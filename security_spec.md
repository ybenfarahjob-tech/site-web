# Security Specification — Phone Number & Gender Analyzer

## 1. Data Invariants
1. **Strict PII Ownership**: Every document under `/users/{userId}`, `/users/{userId}/records/{recordId}`, and `/users/{userId}/imports/{importId}` belongs exclusively to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. **Parent Existence (Master Gate)**: A `PhoneRecord` or `ImportLog` can only be created/read/updated when the parent `/users/{userId}` document exists and belongs to the signed-in user.
3. **Zero Unverified Gender Attribution**: When `gender` is `'Homme'` or `'Femme'`, `genderSource` must be `'Saisie utilisateur'` or `'Source vérifiée'`. When `gender` is `'Non renseigné'`, `genderSource` must be `'Non renseigné'`.
4. **Immutable Ownership & Timestamps**: `ownerId`, `uid`, and `createdAt` can never be altered after creation. Timestamps must equal `request.time`.
5. **No Shadow Fields or Oversized Payloads**: Every write enforces `keys().hasAll(...)` + `keys().hasOnly(...)` on create, `diff().affectedKeys().hasOnly(...)` on update, and explicit string/number bounds on every field.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Cross-user read**: User B attempts `get` on `/users/{userA}/records/{id}`.
2. **Cross-user list**: User B attempts `list` on `/users/{userA}/records`.
3. **Owner spoofing on create**: User A creates record under `/users/{userA}/records/{id}` with `ownerId: userB`.
4. **Unverified email write**: User A with `email_verified: false` attempts to create a record.
5. **Shadow field injection**: User A adds `{ isAdmin: true }` to a `PhoneRecord` create payload.
6. **Oversized ID poisoning**: User A writes a record with a 200-character or special-char document ID.
7. **Invalid gender source**: User A sets `{ gender: "Homme", genderSource: "Non renseigné" }`.
8. **Type poisoning on update**: User A updates `phoneRaw` to a boolean `true`.
9. **Immutable field tampering**: User A updates `ownerId` or `createdAt` on an existing record.
10. **Forged client timestamp**: User A creates a record with `createdAt: Timestamp(2020, 1, 1)` instead of `request.time`.
11. **Oversized notes field (DoW)**: User A inserts a 5,000-character `notes` string.
12. **Blanket import log mutation**: User A attempts to `update` an immutable `ImportLog` record or create one with negative `extractedCount`.
