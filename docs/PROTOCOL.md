# Sealed Santa protocol

This document is the detailed specification behind the Security protocol section of
`AGENTS.md`. Code and tests follow this document; if the two disagree, fix whichever is wrong
and update both.

## 1. Goals

- Members receive only the wishlist and display name of the person they drew. No member,
  including the organizer, can read another member's result through the app, the API, or the
  stored data.
- The stored data alone never contains a wishlist, an exclusion list, an assignment, or an
  envelope payload in plaintext.
- A participant who drops out after the draw can be repaired without giving the dropout's giver
  the dropout's receiver by default.
- A giver can recover their result with their passphrase and nothing else. There is no escrow
  and no passphrase reset; resetting an account password only changes sign-in credentials.

## 2. Roles

| Role | Description |
| --- | --- |
| Member | Authenticated Cognito user who created or joined a room. |
| Organizer | The member who created the room. The only member allowed to draw and repair. The organizer can also be a giver. |
| API Lambda | Stateless HTTP API backed by DynamoDB, KMS and Cognito. Sees plaintext during draw and repair. |
| KMS | Holds the symmetric key. Encryption context binds each ciphertext to a room and a member. |

A room has between 2 and 30 members. A draw needs at least 2 members; the UI recommends at
least 3 so mutual swaps can be avoided.

## 3. Data model

One DynamoDB table (on-demand, partition key `PK`, sort key `SK`). All writes for draw and
repair that must be atomic are done with `TransactWriteItems`.

| Item | PK | SK | Fields |
| --- | --- | --- | --- |
| Room | `ROOM#<roomId>` | `META` | `roomId`, `name`, `budget` (whole rupees, `0` = unset), `organizerSub`, `status` (`open` or `drawn`), `version`, `memberCount`, `createdAt`, `inputRevision` |
| Member | `ROOM#<roomId>` | `MEMBER#<sub>` | `sub`, `displayName`, `joinedAt` |
| Keys | `ROOM#<roomId>` | `KEYS#<sub>` | `publicKeyJwk`, `wrappedPrivateKey` |
| Preferences | `ROOM#<roomId>` | `PREF#<sub>` | `ciphertext` (base64 KMS ciphertext blob) |
| Assignment | `ROOM#<roomId>` | `ASSIGNMENT` | `ciphertext` (base64 KMS ciphertext blob), `version` |
| Envelope | `ROOM#<roomId>` | `ENVELOPE#<sub>` | `envelope` (JSON object from section 5.2), `version` (copy of the payload version, kept for bookkeeping only) |
| User room | `USER#<sub>` | `ROOM#<roomId>` | `roomId`, `role` (`host` or `member`), `joinedAt` |
| Activity | `USER#<sub>` | `ACTIVITY#<at>#<id>` | `id`, `type`, `roomId`, `roomName`, `at`, `expiresAt` (epoch seconds, DynamoDB TTL 90 days after `at`) |
| Profile | `USER#<sub>` | `PROFILE` | `lastUnlockAt`, `lastUnlockRoomId`, `lastUnlockRoomName` |

The room `version` is 0 before the draw, 1 after the draw, and increments by 1 on every repair.
The internal `inputRevision` increments on every key or preference write while the room is open and
is checked by draw and repair transactions; it is not returned in the public room view. Each
envelope keeps its own assignment `version`, so a giver whose receiver is unchanged by a repair
keeps the older envelope and version.

User room items index the rooms a member created or joined and are written in the same transaction
as the room and member items; removing a member in a repair deletes their user room item in the
same transaction. Activity items record only the event type, room id, room name and timestamp
(`room_created`, `room_joined`, `keys_saved`, `preferences_saved`, `draw_completed`,
`member_dropped`, `removed_from_room`, `result_unlocked`), never wishlists, exclusions, matches,
keys, passphrases or tokens; the table TTL attribute `expiresAt` removes them 90 days after the
event. Activity writes for keys, preferences, draw, drop and unlock are best effort and never fail
the user action. The profile item stores the most recent successful unlock (time, room id, room
name) and is overwritten on each unlock.

The room id is 16 random bytes encoded as base64url without padding (22 characters). It is both
the room identifier and the unguessable part of the invite link.

### Limits (validated at the handler boundary)

| Field | Limit |
| --- | --- |
| Room `name` | 1 to 60 UTF-16 code units after trimming, no control, bidi or direction-format characters |
| Room `budget` | integer from 0 to 1000000 (whole rupees); 0 means no budget was set; strings and fractional values are rejected |
| `displayName` | 1 to 40 UTF-16 code units after trimming, no control, bidi or direction-format characters |
| Members per room | 2 to 30 |
| `wishlist` | at most 500 code points and at most 2000 UTF-8 bytes; tabs, newlines and carriage returns are allowed, all other control characters are rejected, and no bidi or direction-format characters are allowed |
| Client passphrase | at least 12 characters, enforced in `crypto/keys.ts` and the key setup form (the server never sees it) |
| `exclusions` | at most 29 distinct current member subs, never self, each a 1 to 64 character member id |
| Serialized preferences plaintext | at most 4096 bytes after JSON encoding (the KMS `Encrypt` limit) |
| Serialized assignment map | at most 4096 bytes after JSON encoding (the KMS `Encrypt` limit); holds for 30 members with Cognito UUID subs (about 1.4 KB) |
| `wrappedPrivateKey` JSON | at most 4096 bytes |
| `publicKeyJwk` | RSA modulus exactly 2048 bits, exponent 65537, no private parameters |

A member who has not submitted preferences is treated as having an empty wishlist and no
exclusions.

## 4. Endpoints

All endpoints are on an HTTP API with a Cognito JWT authorizer. The caller's `sub` comes only
from the verified JWT claims, never from the request body. Members can only read and write
their own keys, preferences and result. The organizer additionally can draw and drop.

Browsers never call the HTTP API directly. The Next.js app exposes a same-origin BFF proxy at
`/api<path>` (for example browser `PUT /api/rooms/{id}/me/keys` maps to API
`PUT /rooms/{id}/me/keys`); the backend endpoints below are unchanged. The BFF is specified in
section 6.5.

| Method | Path | Who | Body | Returns |
| --- | --- | --- | --- | --- |
| POST | `/rooms` | any authenticated user | `{ name, budget?, displayName }`; `budget` is a whole number of rupees, omitted or `0` means unset | Room meta; caller becomes organizer and first member |
| POST | `/rooms/{id}/join` | any authenticated non-member while `open` | `{ displayName }` | Room meta and members. Idempotent for an existing member; 409 when drawn or full |
| PUT | `/rooms/{id}/me/keys` | member, while `open` | `{ publicKeyJwk, wrappedPrivateKey }` | `204` |
| PUT | `/rooms/{id}/me/preferences` | member, while `open` | `{ wishlist, exclusions }` | `204` |
| GET | `/rooms/{id}` | member | none | Room meta and member list (`sub`, `displayName`, `isOrganizer`, `hasKeys`, `hasPreferences`, `joinedAt`). Never keys, ciphertexts or preferences |
| POST | `/rooms/{id}/draw` | organizer, while `open` | none | `{ version: 1 }`. Requires every member to have keys. Returns no assignment |
| POST | `/rooms/{id}/members/{sub}/drop` | organizer, while `drawn`, target is a member other than the organizer | none | `{ version }`. Remaining member count must be at least 2 |
| GET | `/rooms/{id}/me/result` | member, while `drawn` | none | `{ envelope, wrappedPrivateKey, version }` for the caller only; `version` is the stored envelope's assignment version |
| GET | `/me/account` | any authenticated user | none | Caller's account view: `{ account: { sub, email, lastUnlockAt, lastUnlockRoomId, lastUnlockRoomName }, rooms, activity }`. `rooms` lists current memberships newest first (up to 100): `roomId`, `name`, `role`, `status`, `budget`, `memberCount`, `version`, `joinedAt`. `activity` lists the latest 20 events newest first: `id`, `type`, `roomId`, `roomName`, `at` |
| POST | `/rooms/{id}/me/unlock` | member, while `drawn` | `{ version }` | `204`. Records the caller's last unlock and a `result_unlocked` activity after checking membership, drawn status and that `version` matches the caller's stored envelope version (`409 version_mismatch` otherwise) |

Keys and preferences are locked once the room is drawn. Joining is closed once the room is
drawn. The organizer cannot drop themselves through the drop endpoint. Account endpoints return
only the caller's own data: `email` comes from the verified JWT claims and no endpoint returns
another member's email, keys, preferences or envelope. `POST /rooms/{id}/me/unlock` carries only
the version the browser just opened, never the passphrase or decrypted payload.

## 5. Cryptography

All WebCrypto usage is `globalThis.crypto.subtle` in `crypto/*.ts`, so the same modules run
in the Next.js browser bundle, in Node 22 tests and in the Lambda. The backend and the web app
import those modules directly and never reimplement them. Base64 in protocol JSON fields is
standard base64 (RFC 4648 section 4) with padding. AES-GCM uses 12-byte IVs and 128-bit tags.

### 5.1 Keypair and wrapped private key (browser only)

1. Generate an RSA-OAEP keypair, 2048-bit modulus, public exponent 65537, hash SHA-256.
   Public key is extractable; the private key is extractable only long enough to export it.
   After upload the browser keeps only a freshly imported non-extractable decrypt key for the
   session; the generated extractable private key is discarded.
2. Export the public key as a JWK restricted to
   `{ kty: "RSA", n, e, alg: "RSA-OAEP-256", use: "enc" }`.
3. Export the private key as PKCS#8 DER, encrypt it with a key derived from the passphrase, and
   store only the resulting JSON object as `wrappedPrivateKey`:

```json
{
  "v": 1,
  "kdf": "PBKDF2-SHA256",
  "iterations": 600000,
  "salt": "<base64, 16 random bytes>",
  "iv": "<base64, 12 random bytes>",
  "ciphertext": "<base64 AES-256-GCM ciphertext of the PKCS#8 DER bytes>"
}
```

- PBKDF2-SHA256, 600000 iterations, 16-byte salt, 256-bit derived key.
- AES-256-GCM additional authenticated data: the UTF-8 bytes of `sealed-santa:keywrap:v1`.
- The passphrase must be at least 12 characters (`MIN_PASSPHRASE_LENGTH` in `crypto/keys.ts`).
- Wrapping for the session (`wrapPrivateKeyForSession`) and unwrapping must import the private
  key with `extractable: false` and usages `["decrypt"]`.
- A wrong passphrase or any tampered field fails GCM authentication and throws. The unwrapped
  key lives only in memory. The passphrase never leaves the browser and is never stored.

The server validates the public JWK only (modulus size, exponent, algorithm, use, no private
fields) and stores the wrapped blob without being able to read it.

### 5.2 Envelope

At draw and repair the Lambda seals one envelope per giver. The envelope is JSON:

```json
{
  "v": 2,
  "alg": "RSA-OAEP-256+A256GCM",
  "wrappedKey": "<base64 RSA-OAEP-SHA256 ciphertext of the 32-byte AES key>",
  "iv": "<base64, 12 random bytes>",
  "ciphertext": "<base64 AES-256-GCM ciphertext of the payload>"
}
```

The AES-256-GCM plaintext is the UTF-8 JSON encoding of:

```json
{
  "receiverName": "<display name of the receiver>",
  "wishlist": "<receiver's wishlist, empty string if none>",
  "budget": 500,
  "version": 1
}
```

- A fresh random 32-byte AES key and a fresh 12-byte IV are generated for every envelope.
- AES-GCM additional authenticated data: the UTF-8 bytes of the JSON array
  `["sealed-santa:envelope:v2", roomId, giverSub, version]`, where `version` equals
  `payload.version`. A valid ciphertext therefore cannot be replayed for another room, giver or
  version. The browser opens the envelope with `{ roomId, giverSub, version }` from the result
  response and binds the displayed result to that version.
- The AES key is wrapped with the giver's RSA public key using RSA-OAEP with SHA-256.
- `v` at the top level is the envelope format version (currently `2`; version 1 used free-form
  budget text). `payload.version` is the assignment version at which this envelope was sealed.
- Validation requires the decoded `wrappedKey` to be exactly 256 bytes, `ciphertext` at most
  4096 bytes, `budget` an integer from 0 to 1000000, and payload fields within their protocol
  limits (receiverName 40, wishlist 500 code points / 2000 bytes).
- Opening an envelope returns the parsed payload and throws on any authentication failure or
  malformed field.

### 5.3 KMS

One symmetric KMS key in `ap-south-1`. Plaintext is encrypted with `kms:Encrypt` and stored as
base64 of `CiphertextBlob`.

| Data | Encryption context |
| --- | --- |
| Preferences | `{ roomId, memberSub: <member sub> }` |
| Assignment map | `{ roomId, memberSub: "@assignment" }` |

The assignment map plaintext is the UTF-8 JSON object mapping giver sub to receiver sub, with
keys sorted. Decryption must pass the same encryption context, so a ciphertext cannot be
replayed as another member's item or in another room.

The key policy grants `kms:Encrypt` to the Preferences, Draw and Repair Lambda roles, and
`kms:Decrypt` only to the Draw and Repair roles, with a policy condition requiring both
`kms:EncryptionContext:roomId` and `kms:EncryptionContext:memberSub` to be present on every
request. Other Lambda roles have no KMS permissions. Account administration is still possible for
the AWS account root, which is recorded as an honest limit in `docs/THREAT_MODEL.md`.

## 6. Flows

### 6.1 Key setup and preferences

```mermaid
sequenceDiagram
    participant B as Browser
    participant BFF as Next.js BFF (/api)
    participant C as Cognito
    participant API as API Lambda
    participant KMS as KMS
    participant DB as DynamoDB

    B->>C: Sign in, obtain JWT
    B->>B: Generate RSA keypair in memory
    B->>B: Wrap private key with passphrase (PBKDF2 + AES-GCM)
    B->>BFF: PUT /api/rooms/{id}/me/keys with Bearer JWT, public JWK, wrapped key
    BFF->>API: PUT /rooms/{id}/me/keys with Bearer JWT and JSON body
    API->>API: Validate JWK and blob limits
    API->>DB: Store public JWK and wrapped key
    API-->>BFF: 204
    BFF-->>B: 204 (no-store)
    B->>BFF: PUT /api/rooms/{id}/me/preferences with wishlist, exclusions
    BFF->>API: PUT /rooms/{id}/me/preferences with Bearer JWT and JSON body
    API->>API: Validate input and member subs
    API->>KMS: Encrypt with context (roomId, memberSub)
    KMS-->>API: Ciphertext blob
    API->>DB: Store ciphertext only
    API-->>BFF: 204
    BFF-->>B: 204 (no-store)
```

### 6.2 Draw

```mermaid
sequenceDiagram
    participant O as Organizer browser
    participant BFF as Next.js BFF (/api)
    participant API as API Lambda
    participant DB as DynamoDB
    participant KMS as KMS

    O->>BFF: POST /api/rooms/{id}/draw with Bearer JWT
    BFF->>API: POST /rooms/{id}/draw with Bearer JWT
    API->>DB: Load room and members
    API->>API: Check caller is organizer, room open, every member has keys
    API->>DB: Load preference ciphertexts
    API->>KMS: Decrypt each preference with its (roomId, memberSub) context
    API->>API: Run core draw in memory
    API->>API: Seal one envelope per giver with the giver's public JWK
    API->>KMS: Encrypt assignment map with (roomId, "@assignment")
    API->>DB: Transaction: assignment, envelopes, room status drawn, version 1
    API-->>BFF: { version: 1 }
    BFF-->>O: { version: 1 } (no-store)
    Note over API: Plaintext exists only in memory and is never logged
```

### 6.3 Reading a result

```mermaid
sequenceDiagram
    participant G as Giver browser
    participant BFF as Next.js BFF (/api)
    participant API as API Lambda
    participant DB as DynamoDB

    G->>BFF: GET /api/rooms/{id}/me/result with Bearer JWT
    BFF->>API: GET /rooms/{id}/me/result with Bearer JWT
    API->>DB: Load caller's envelope and wrapped private key
    API-->>BFF: { envelope, wrappedPrivateKey, version }
    BFF-->>G: { envelope, wrappedPrivateKey, version } (no-store)
    G->>G: Derive key from passphrase, unwrap private key (non-extractable)
    G->>G: Unwrap envelope AES key and decrypt payload in memory
    G->>G: Show receiver name, wishlist and budget
    G->>BFF: POST /api/rooms/{id}/me/unlock with { version } (best effort)
    BFF->>API: POST /rooms/{id}/me/unlock with Bearer JWT
    API->>DB: Verify membership, drawn status, envelope version; update profile and activity
```

### 6.4 Dropout repair

```mermaid
sequenceDiagram
    participant O as Organizer browser
    participant BFF as Next.js BFF (/api)
    participant API as API Lambda
    participant DB as DynamoDB
    participant KMS as KMS

    O->>BFF: POST /api/rooms/{id}/members/{sub}/drop with Bearer JWT
    BFF->>API: POST /rooms/{id}/members/{sub}/drop with Bearer JWT
    API->>DB: Load room, members, assignment ciphertext
    API->>API: Check caller is organizer, target is another member, 2+ remain
    API->>KMS: Decrypt assignment map and remaining preferences
    API->>API: Run core repair (bounded re-match, widen if needed)
    API->>API: Seal new envelopes only for givers whose receiver changed
    API->>KMS: Encrypt updated assignment map
    API->>DB: Transaction: update assignment, changed envelopes, remove member and their items, bump room version
    API-->>BFF: { version }
    BFF-->>O: { version } (no-store)
```

### 6.5 BFF proxy (Next.js Route Handler)

The web app is a Next.js server app hosted on Amplify Hosting. `web/app/api/[...path]/route.ts`
is the only path from the browser to the backend. It runs on the Node.js runtime with
`dynamic = "force-dynamic"`, and every response carries `cache-control: no-store`,
`x-content-type-options: nosniff`, `referrer-policy: no-referrer` and
`content-security-policy: default-src 'none'; frame-ancestors 'none'`. App pages served by
Next.js also set CSP, HSTS, Referrer-Policy, X-Content-Type-Options, X-Frame-Options and
Permissions-Policy via `web/next.config.ts`, with `poweredByHeader: false`.

- Allowlist: exact method and segment-shape matching for the ten backend routes in section 4:
  `POST /rooms`, `POST /rooms/{id}/join`, `GET /rooms/{id}`,
  `PUT /rooms/{id}/me/keys`, `PUT /rooms/{id}/me/preferences`, `POST /rooms/{id}/draw`,
  `POST /rooms/{id}/members/{sub}/drop`, `GET /rooms/{id}/me/result`, `GET /me/account` and
  `POST /rooms/{id}/me/unlock`. `{id}` must match
  `^[A-Za-z0-9_-]{22}$` and `{sub}` `^[A-Za-z0-9_-]{1,64}$`. Anything else gets 404
  `{code:"not_found",message:"Not found"}` without an upstream call. Other HTTP methods get 405.
- Authentication: the incoming request must have an `Authorization: Bearer <token>` header;
  otherwise the BFF returns 401 `unauthorized` without an upstream call. Only that header and
  `Content-Type: application/json` for bodies are forwarded. Cookies, `Host`, `Origin`,
  `X-Forwarded-*` and other incoming headers are dropped. The token is verified downstream by the
  HTTP API's Cognito JWT authorizer, not by the BFF.
- Bodies: requests with a body must declare the exact `application/json` media type (parameters
  such as charset are ignored), are limited to 32 KB with a streaming cap (413
  `payload_too_large`), and are forwarded unchanged. Routes without a body (`GET`, draw, drop)
  forward no body.
- Upstream: the base URL comes from server-only `SEALED_SANTA_API_URL`, which must be an
  `https://` origin with no path, query, hash or credentials (`http://` is allowed only for
  `localhost`, `127.0.0.1` or `[::1]` local development). Missing or invalid config returns 503
  `config_error`. The upstream URL is the base plus the validated, URL-encoded path segments.
  Fetches use `cache: "no-store"`, `redirect: "manual"` and a 40-second timeout; network or
  timeout failures return 502 `upstream_unavailable`.
- Responses: upstream status and a JSON body are returned unchanged, with only JSON
  `content-type` and the response security headers. Non-JSON upstream bodies are rejected with
  502 `bad_upstream_response`, as are invalid JSON and responses over 256 KB; the response cap is
  enforced while streaming with cancellation on overflow. `204` returns an empty body. No CORS
  headers are added and API Gateway has no CORS configuration.
- The proxy logs no tokens, headers, bodies or plaintext.
- Explicit local development mode (`NEXT_PUBLIC_SEALED_SANTA_LOCAL=true`, never set in deployed
  builds) keeps the same allowlist and headers but dispatches to the real backend handlers with
  the in-memory repository and fake KMS, plus a local `/api/local-auth/[action]` endpoint for
  auto-confirmed accounts, password reset codes and HMAC session tokens. All local state is in
  process memory and resets on restart. The app fails closed (throws) when this flag is enabled
  while Amplify Hosting build markers are present.

### 6.6 Account authentication and password reset

Deployed accounts use Cognito email/password sign-in through `amazon-cognito-identity-js` (SRP,
public client without a secret). Sign-up requires email confirmation with resend support, sign-in
refreshes sessions through the SDK, and sign-out revokes the refresh token. The user pool enforces
the password policy (at least 8 characters with upper and lower case and a number).

Password reset uses Cognito's forgot-password flow: the browser requests a reset code for an email
address, Cognito emails a code to the verified address, and the browser confirms the code with a
new password. `UserNotFoundException` and `NotAuthorizedException` from the reset request resolve
as success so the form does not reveal whether an account exists or is confirmed; an unknown
account at confirmation is reported as `CodeMismatchException`. No password or reset code is sent
to the app's BFF or logged. Resetting the account password never changes or recovers the
browser-side result passphrase.

Local mode supports `signup`, `signin`, `forgot-password` and `reset-password` under
`/api/local-auth/[action]`. Passwords are stored as scrypt hashes with a per-user salt. Session
tokens are HMAC-SHA256-signed with a per-process secret, expire after 24 hours, and carry a token
version; a password reset increments the version, so previously issued local tokens get `401`.
Reset codes are six random digits stored only as an HMAC-SHA256 hash, expire after 10 minutes, and
are discarded after five failed attempts (`429 LimitExceededException`); expired codes return
`400 ExpiredCodeException`. Because local mode has no email sender, `forgot-password` returns the
code as `localResetCode` for display on screen; unknown emails receive a random code that matches
nothing. This field is never produced in deployed mode.

### 6.7 Browser state and refresh behavior

The browser never stores wishlists, matches, passphrases or unwrapped keys. The app-owned
`localStorage` entries are limited to:

- the local-mode session token (`sealed-santa:local-session`), accepted only while local mode is
  enabled;
- a device-local recent exchange list under `sealed-santa:exchanges:<sub>` holding at most 8
  entries of `{roomId, name, status, lastOpenedAt}`. It is refreshed from `GET /rooms/{id}` on the
  signed-in home page and pruned when that request returns 403 or 404.

A room page keeps its `GET /rooms/{id}` view fresh by polling every 12 seconds while the tab is
visible and ready, by refreshing on window focus and `visibilitychange`, and through a manual
Refresh control that shows the last successful check time. Initial-load failures show a retry
state; background poll failures stay silent. A 403 on refresh means the caller was removed and
clears any unlocked key and the saved exchange entry. While the room is open, a saved wishlist is
shown collapsed and replacing it requires an explicit opt-in with a blank form, so reloading and
saving cannot silently overwrite stored preferences with an empty value. Results check a fresh
`GET /rooms/{id}/me/result` after a room-version change: unchanged envelope versions keep the
opened result, changed versions hide it until reopened. After a successful unlock the browser
posts `POST /rooms/{id}/me/unlock` with the opened version and ignores failures. The account page
fetches `GET /me/account` on load and on Refresh and stores nothing extra in the browser. A `401`
from a browser API request signs the user out, clearing the stored session and in-memory keys.

### 6.8 Platform limits and operations

- HTTP API throttling defaults to burst 50 / rate 20 requests per second; `POST
  /rooms/{id}/draw` and `POST /rooms/{id}/members/{sub}/drop` are limited to burst 5 / rate 2.
- Lambda concurrency is bounded by the account's unreserved concurrency pool; per-function
  `ReservedConcurrentExecutions` caps are omitted from the template because a new account's
  default quota is lower than the sum of the caps. API Gateway throttling and the draw/drop route
  limits still bound abuse and KMS/DynamoDB load.
- API access logs record only request id, route key, status, latency and time (no headers,
  tokens, query strings or bodies) and are retained for 14 days.
- CloudWatch alarms cover draw/repair errors, throttles and timeouts plus API 4xx/5xx rates; an
  optional `AlertEmail` stack parameter subscribes an email address to the SNS alarm topic.
- DynamoDB point-in-time recovery is enabled, and the table, Cognito user pool and KMS key use
  `Retain` deletion policies so stack deletion does not destroy rooms, accounts or the key needed
  to decrypt retained ciphertext.
- Cognito ID and access tokens last 1 hour and refresh tokens 7 days; token revocation is enabled
  and called on sign-out, auth sessions last 5 minutes and user pool deletion protection is
  active. The HTTP API JWT authorizer validates signature, issuer, audience and expiry only, so a
  revoked ID token remains accepted until it expires. MFA is not enabled (documented accepted
  risk).

## 7. Draw

`core/draw.ts` exposes `draw({ members, exclusions, rng })`. It is pure, synchronous and has
no I/O. `rng` is an injectable function returning floats in `[0, 1)`; tests pass a seedable
generator.

- `members` is a list of member ids. `exclusions` is an iterable of `[a, b]` pairs.
- Hard constraints: a giver never receives themselves, and no giver receives someone they are
  excluded with. Exclusions are symmetric: if either member lists the other, neither may give
  to the other.
- Soft constraint: avoid mutual swaps (two-cycles). The search first looks for a valid
  assignment with no two-cycles. Only if none exists does it allow them.
- Search: a polynomial perfect-matching feasibility check rejects impossible inputs first.
  Then a randomized backtracking search with a minimum-remaining-values heuristic visits the most
  constrained giver first and is bounded by a fixed node budget (`MAX_SEARCH_NODES`). Mutual
  swaps are forbidden in the first pass and allowed only in a second pass. If a randomized pass
  exhausts its budget, the valid perfect matching from the feasibility check is used as fallback.
- If no valid assignment exists, throw `NoValidDrawError`.
- The result is a `Map` from giver to receiver. A member list with fewer than 2 members, or
  duplicate ids, is invalid input.

The randomized backtracking does not guarantee a uniform distribution over all valid
assignments. It guarantees that the result is valid, depends only on the inputs and the rng,
and is not deterministic across rng values.

## 8. Dropout repair

`core/repair.ts` exposes
`repair({ assignments, dropoutId, exclusions, rng, k = 3 })`. It is pure and synchronous.

Given a completed assignment and the dropout `D`:

1. `P` is the giver whose receiver is `D`. `S` is the receiver `D` was giving to.
2. `G` is the set of remaining givers (everyone except `D`). If `|G| < 2`, throw
   `RepairImpossibleError`: one member cannot give to anyone else. `k` must be at least 2;
   `k = 1` is the leaky splice and is rejected with `RangeError`.
3. Let `K = { P }` plus `min(k, |G|) - 1` distinct givers chosen at random from `G \ {P}`.
4. The target set for `K` is `T = { S } ∪ { oldReceiver(g) for g in K \ {P} }`. This set always
   has `|K|` members: `S` was given by `D`, who is not in `K`. The giver `P`'s old receiver `D`
   is gone and is not a target.
5. Check feasibility with a polynomial perfect-matching search for `K` to `T` with no
   self-gifts and no excluded pairs among remaining members. If feasible, find a randomized
   bijection using the same bounded MRV search as the draw: first forbidding two-cycles among the
   new edges, then allowing them, with the feasibility matching as fallback. Old receivers of
   givers outside `K` stay where they are.
6. If no matching exists and `|K| < |G|`, add one giver chosen at random from `G \ K` to `K`,
   recompute `T` and retry.
7. If no matching exists with `K = G`, throw `RepairImpossibleError`. With `K = G`, `T` is
   exactly `G` (the old assignment covered every remaining member except `S`, and `D`'s slot is
   replaced by `S`), so this step is a complete search over all valid re-draws of the remaining
   members. No valid assignment exists.
8. Givers outside `K` keep their receiver and their existing envelope. A giver in `K` whose
   receiver changed gets a new envelope sealed with the new receiver's display name, wishlist
   and the room budget, with `payload.version = oldVersion + 1`. A giver in `K` whose receiver
   happens to be unchanged keeps the old envelope. The room version becomes `oldVersion + 1`.
9. The dropped member's member, keys, preferences and envelope items are deleted in the same
   transaction as the update.

Because `P` is placed among `k` re-matched givers and the matching is randomized, `P`'s new
receiver is one of `k` targets rather than always `S`. The probabilistic and collusion limits of
this mechanism are listed in `docs/THREAT_MODEL.md`.
