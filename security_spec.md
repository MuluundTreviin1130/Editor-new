# Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **PII Isolation**: `/users/{userId}` holds private email/ORCID/plan fields and is strictly readable and writable only by `request.auth.uid == userId`. Blanket `list` queries on `/users` are forbidden.
2. **Master Gate RBAC**: Every sub-collection under `/workspaces/{projectId}` (`members`, `revisions`, `chunks`, `messages`, `comments`, `tasks`, `reviewRounds`, `items`, `styles`) requires an existing `/workspaces/{projectId}/members/{request.auth.uid}` document with an authorized role (`owner`, `editor`, or `reviewer`). Removing a member revokes all access immediately.
3. **Immutable Revisions**: `/workspaces/{projectId}/revisions/{revId}` and its `/chunks/{chunkId}` are strictly append-only (no `update` or `delete`), ensuring comments, chat links, and frozen submission baselines can never be silently tampered with.
4. **Optimistic Concurrency on Head Revision**: Updating `headRev` on `/workspaces/{projectId}` requires `incoming().headRev == existing().headRev + 1` and `existsAfter(...)` on the newly created revision document so head pointers and revision content stay atomic.
5. **Terminal State Lock**: Once a `ReviewRound` reaches `status == 'submitted'`, non-owner edits to that round are blocked.
6. **Verified Identity & Server Timestamps**: Every write requires `request.auth != null && request.auth.token.email_verified == true` and enforces `createdAt == request.time` / `updatedAt == request.time`.

## 2. The Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read** on `/workspaces/proj1/messages/m1`.
2. **PII blanket scrape** (`list` or `get` on `/users/otherUser`) by another authenticated user.
3. **Shadow field injection** (`isAdmin: true`) on `/users/{uid}` create or update.
4. **Role self-escalation** updating `/workspaces/proj1/members/{uid}` from `reviewer` to `owner`.
5. **Non-member subcollection write** creating a message in `/workspaces/proj1/messages/m2` without membership.
6. **Identity spoofing** setting `authorUid: "victimUid"` on a `TeamMessage` or `TeamComment`.
7. **ID poisoning** writing to `/workspaces/proj1/comments/<200-char-invalid-id>` with special chars or >128 chars.
8. **Revision tampering** calling `update` or `delete` on `/workspaces/proj1/revisions/rev1`.
9. **Concurrency bypass** setting `headRev: 99` when `existing().headRev == 3` or without creating the matching `revisions/{headRevId}` doc.
10. **Client-forged timestamp** setting `createdAt` to a past timestamp instead of `request.time`.
11. **Oversized array / value poisoning** passing `mentions` with 25 entries or a 50KB `title` string.
12. **Terminal state bypass** modifying a `ReviewRound` whose existing `status == 'submitted'`.
