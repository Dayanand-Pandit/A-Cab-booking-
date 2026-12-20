# Security Specification — Metroline Cab Booking

## 1. Data Invariants

1. **Identity & PII Isolation**:
   - `users/{userId}` stores customer email/phone and is readable/writable strictly by `userId == request.auth.uid` or a verified admin.
   - `drivers/{driverId}` stores driver phone/license PII and is readable/writable strictly by verified admins.
   - `slotLocks/{lockId}` contains zero PII (only `vehicleId`, `dateKey`, `startMinute`, `endMinute`, `bufferMinutes`, `status`) so visitors can check open slots safely without seeing any passenger data.
2. **Booking Integrity & Atomicity**:
   - Every `bookings/{bookingId}` creation must be paired atomically with a `slotLocks/{bookingId}` document (`existsAfter` + `getAfter`), must reference an existing active vehicle, must initialize with `status: 'confirmed'`, `paymentStatus: 'pay_on_arrival'`, empty driver fields, and `customerId == request.auth.uid`.
   - Cancelling a booking must atomically transition the matching `slotLocks/{bookingId}` document to `status: 'released'`.
   - Clients can only cancel their own booking when `status` is `confirmed` or `driver_assigned` (never after `started`, `completed`, or `cancelled`).
3. **Admin Privileges & Verified Identity**:
   - Admin access requires `request.auth.token.email_verified == true` AND either the bootstrapped verified email `shitalpandit813@gmail.com` or an entry in `/admins/{uid}`.
4. **Temporal & Schema Integrity**:
   - Every string field has strict `.size()` bounds matching `firebase-blueprint.json`.
   - `createdAt` must equal `request.time` on create and remain immutable on update.
   - `updatedAt` must equal `request.time` on every write.
   - No shadow/ghost fields are allowed (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on Booking Create**: Setting `customerId` to another user's UID -> DENIED.
2. **Unverified Admin Email Spoof**: Token email `shitalpandit813@gmail.com` with `email_verified: false` -> DENIED.
3. **Shadow / Ghost Field Injection**: Adding `isAdmin: true` or `discountPercent: 100` to `bookings` create -> DENIED by `hasOnly`.
4. **Orphaned Booking Without SlotLock**: Creating `bookings/bk_orphan` without creating `slotLocks/bk_orphan` in the same batch -> DENIED by `existsAfter`.
5. **Orphaned SlotLock Without Booking**: Creating `slotLocks/bk_ghost` to DoS a vehicle without a matching booking -> DENIED by `existsAfter`.
6. **Fake Payment Status on Create**: Creating a booking with `paymentStatus: 'paid'` -> DENIED.
7. **Status Shortcutting on Create**: Creating a booking with `status: 'completed'` or `driver_assigned` -> DENIED.
8. **Post-Start Client Cancellation**: Customer updating a booking whose `status` is `'started'` to `'cancelled'` -> DENIED.
9. **Customer Self-Assigning Driver / Fare Tampering**: Customer updating `finalFare` or `driverId` on their own booking -> DENIED by `affectedKeys().hasOnly(['status', 'updatedAt'])`.
10. **Cross-User Booking List Scrape**: Non-admin running `list` on `/bookings` without `where('customerId', '==', uid)` -> DENIED.
11. **Driver PII Read by Non-Admin**: Authenticated rider reading `/drivers/drv-01` -> DENIED.
12. **Client Timestamp Forgery / ID Poisoning**: Creating a doc with `createdAt` set to a fake past timestamp or a 500-char document ID -> DENIED by `request.time` and `isValidId()`.
