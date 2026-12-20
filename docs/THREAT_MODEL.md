# Sealed Santa threat model

This document describes what each party can see, which attacks the design mitigates, and what
it does not protect against. Claims here must match the code and `docs/PROTOCOL.md`.

## 1. Assets

- The assignment: who gives to whom.
- Wishlists and exclusion lists.
- Each giver's passphrase, unwrapped private key, and decrypted envelope payload.
- Cognito tokens.
- Non-secret metadata: room name, budget, member list and display names, join times, room
  status and version, approximate ciphertext sizes, and per-user account records (room
  memberships with roles, action types and timestamps, last unlock time and room).

## 2. Parties and what they can see

| Party | Can see | Cannot see through the deployed system | Trust assumption |
| --- | --- | --- | --- |
| Member | Own passphrase, own private key in browser memory, own decrypted envelope, own preferences, public room metadata | Other members' envelopes, wishlists, preferences or assignments. Every member learns only their own receiver | Browser and device are not compromised; passphrase is strong and not shared |
| Organizer | Everything a member sees, plus the ability to draw, repair and drop members other than themselves | Assignments and wishlists through the API or table. The organizer has no KMS decrypt permission | Follows the protocol, but may be curious; may disrupt availability |
| API Lambda | Plaintext preferences and assignment during draw and repair, plus all stored ciphertexts, public keys and per-user account records | Nothing in memory during those requests is hidden from the code running there | Deployed code matches the public repository and does not log plaintext |
| AWS account root or administrator | Everything an administrator chooses to access; can change Lambda code, IAM and the KMS key policy | Nothing, if the administrator acts maliciously | Operationally trusted. Not defended against cryptographically |
| KMS | Plaintext passed to `Encrypt` and `Decrypt`, and the encryption context | Other data | AWS managed service |
| Storage reader (table export, backup, snapshot) | Ciphertexts, public keys, wrapped private keys, per-user account records and metadata | Wishlists, exclusions, assignments, envelope payloads, passphrases, unwrapped private keys | Cannot break RSA-2048 or AES-256 and cannot guess a strong passphrase |
| Cognito | Account email and authentication events | Room data | Trusted identity provider |
| Network attacker | TLS metadata on both hops (browser to Amplify Hosting, Amplify Hosting to API Gateway) | Request and response bodies, which are inside TLS | TLS is not broken |
| Amplify Hosting Next.js server and BFF proxy | The Cognito ID token sent as `Authorization`, every API request body (including preference plaintext on upload), every API response body (ciphertexts, envelopes, wrapped private keys), and room metadata | The passphrase, the unwrapped private key, and decrypted envelope payloads, which only exist in browser memory. Cannot reach API routes outside the allowlist and holds no AWS credentials for DynamoDB, KMS or Cognito | Runs the reviewed Next.js build from this repository; a compromised or modified server can forward tokens or tamper with responses, which is equivalent to client/server compromise |

### Data flow

| Hop | Protocol | Carries |
| --- | --- | --- |
| Browser to Amplify Hosting Next.js server | HTTPS, same origin `/api/...` | `Authorization: Bearer <Cognito ID token>`, JSON request bodies, and JSON responses. No cookies or third-party origins are involved |
| Next.js server to API Gateway | HTTPS, server-to-server | Only the allowlisted method and path, the caller's `Authorization` header, and `Content-Type: application/json` for bodies. Upstream URL is server-only config |
| Browser to Cognito | HTTPS | Sign-in and token refresh handled by `amazon-cognito-identity-js` |

The browser never calls API Gateway directly. API Gateway has no CORS configuration, and the BFF
route handler adds no CORS headers.

## 3. Threats and mitigations

| Threat | Mitigation |
| --- | --- |
| Organizer reads the table or calls the API to learn who drew whom | Assignment map and preferences are KMS-encrypted. Envelopes are encrypted to each giver's RSA key. The API returns only the caller's own envelope. The organizer's IAM user has no KMS decrypt permission |
| Table, backup or snapshot leaks | Only ciphertexts, public keys and wrapped private keys are stored. No plaintext wishlist, exclusion, assignment or envelope payload is persisted |
| Member calls endpoints as another member | Cognito JWT authorizer. The caller identity comes only from the verified token. Every handler checks membership, and draw/drop check that the caller is the organizer |
| BFF proxy is abused as an open proxy to the API or the internet | The Next.js route handler matches the method and path against an exact allowlist of the ten backend routes (room ids and member subs validated by character set and length) and returns 404 without an upstream call for anything else. The upstream base URL is fixed server config (an `https://` origin; plain `http://` is accepted only for localhost development), redirects are not followed, and no arbitrary headers are forwarded |
| BFF proxy leaks the API URL or tokens or persists payloads | `SEALED_SANTA_API_URL` is server-only and read at runtime. Responses use `cache-control: no-store`; the proxy logs no tokens, headers or bodies. The route handler never sees the passphrase or unwrapped private key, which stay in the browser |
| BFF proxy is flooded with oversized or slow requests | Requests without a well-formed `Authorization: Bearer` header get 401 before any upstream call; request bodies require the exact JSON media type and are capped at 32 KB (413); non-JSON, invalid or oversized upstream responses are rejected with 502 while streaming; upstream fetches time out after 40 seconds (502). Amplify Hosting compute also limits request duration and concurrency. Direct API callers face HTTP API throttling and Lambda reserved concurrency |
| XSS or clickjacking on app pages | Next.js sends CSP (`default-src 'self'`, no objects, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`), HSTS, Referrer-Policy `no-referrer`, X-Content-Type-Options, X-Frame-Options and Permissions-Policy, and disables the `x-powered-by` header |
| Abuse drains KMS, DynamoDB or Lambda quota | HTTP API defaults to burst 50 / rate 20 with lower draw/drop limits (burst 5 / rate 2); Lambda reserved concurrency caps Draw/Repair at 2 and the other handlers at 5 each; CloudWatch alarms cover errors, throttles, timeouts and API 4xx/5xx |
| Browser cross-site requests use the user's API authority | API calls carry an explicit `Authorization` header from `localStorage`, not cookies, so a cross-site page has no ambient credentials to replay. `credentials: "omit"` is used on browser fetches |
| BFF response body is read as HTML | Proxy responses set `x-content-type-options: nosniff` and only forward JSON or plain-text content types. API responses never contain decrypted envelopes |
| Member tries to read another member's envelope or keys | There are no endpoints that return another member's envelope, keys or preferences. Envelopes are additionally encrypted to the owner's public key |
| Member tries to read or forge another member's account data | `GET /me/account` derives the caller's `sub` and email from the verified JWT and reads only `USER#<sub>` items; `POST /rooms/{id}/me/unlock` checks membership, drawn status and that the supplied version matches the caller's stored envelope version. Activity records contain only event type, room id, room name and timestamp, never plaintext, keys or tokens |
| Stored ciphertext is moved between rooms or members | KMS encryption context binds preferences to `(roomId, memberSub)` and the assignment to `(roomId, "@assignment")`; the KMS key policy itself requires both context keys to be present. Decryption with a different context fails |
| Ciphertext or envelope is modified or replayed in another context | AES-GCM authentication on wrapped private keys and envelopes, with envelope AAD bound to `(roomId, giverSub, version)`; RSA-OAEP integrity on wrapped keys; KMS integrity on KMS ciphertexts. Validation requires a 256-byte wrapped key and bounded ciphertext/payload sizes |
| Match violates a constraint (self-gift, exclusion) | The draw is a permutation that forbids self-gifts and excluded pairs; exclusions are treated as symmetric. Covered by unit tests |
| Dropout repair leaks the dropout's receiver to the dropout's giver | The dropout's giver is re-matched together with `k - 1` random other givers (default `k = 3`) against the widened target set. Only changed givers receive new envelopes and a new version. Covered by tests over many seeds |
| Lambda logs leak secrets | Code rule: never log request bodies, plaintext, keys or tokens. Log event names and ids only |
| Two concurrent draw or repair requests race | Draw and repair writes are single DynamoDB transactions with condition checks on room status and version |
| Oversized input exceeds KMS limits or bloats storage | Handler validates types, lengths, counts and KMS plaintext size before calling KMS. Control, bidi and direction-format characters are rejected in single-line fields and wishlists |
| Stolen tokens stay valid indefinitely | Cognito ID and access tokens expire after 1 hour and refresh tokens after 7 days; sign-out calls Cognito token revocation and clears browser tokens, and deletion protection is active on the user pool. The API Gateway JWT authorizer validates signature and expiry only, not revocation, so a stolen ID token remains usable until it expires (at most 1 hour); a custom authorizer would be needed to close that window |
| Excluded member joins through a leaked link | The invite link contains a 128-bit random room id. Joining closes when the room is drawn |

## 4. Honest limits

- **The server sees plaintext during draw and repair.** The Lambda decrypts preferences and
  computes the assignment in memory, and KMS sees the same plaintext. A malicious operator who
  can deploy different Lambda code, or an AWS account administrator who can change IAM and the
  key policy, can read everything. The design prevents storing, logging or returning plaintext
  through the deployed system; it does not protect against a malicious host.
- **The Amplify-hosted Next.js server is part of the trusted server path.** The BFF route
  handler runs in AWS-managed Amplify Hosting compute and forwards authenticated API calls. It
  sees the caller's Cognito ID token and all API request and response bodies in memory, including
  preference plaintext while an upload is in flight and ciphertexts, envelopes and wrapped
  private keys on reads. It does not need and is never sent the passphrase or unwrapped private
  key. A malicious deployment, compromised build or AWS account administrator controlling
  Amplify Hosting is equivalent to a malicious server: it can capture tokens, drop or alter
  preferences and results, or serve modified client code. The allowlist, body caps and `no-store`
  headers limit what the proxy forwards and caches; they do not defend against a compromised host.
- **A malicious server can forge results.** The Lambda seals envelopes using public keys it
  stores itself, so a compromised server can seal wrong content or substitute public keys. A
  client cannot verify its result against an independent channel.
- **Offline passphrase guessing.** Anyone who obtains a wrapped private key can try passphrases
  offline. PBKDF2-SHA256 with 600000 iterations slows guessing but does not stop a weak
  passphrase. The app enforces a 12-character minimum, but use a long, unique passphrase.
- **No recovery.** A forgotten passphrase means a lost result. There is no escrow, and the
  organizer cannot reset it. Resetting the account password only changes sign-in credentials and
  cannot recover the result passphrase.
- **Repair privacy is probabilistic, not absolute.** With `k = 3`, the dropout's giver receives
  the dropout's former receiver with probability of roughly 1 in 3 when all matchings are valid,
  and in that case learns the dropout's target. If all `k` re-matched givers compare notes, they
  can infer more. Widening to a full re-draw re-assigns everyone. Sampling is randomized but not
  proven uniform.
- **Envelope versions are not rollback protection.** A client can display the version of the
  envelope it decrypted, but it has no trusted record of the latest version. A malicious server
  could serve an old envelope together with the same wrapped key.
- **Metadata is visible.** Room name, budget, member list, display names, join times, status,
  version and ciphertext sizes are stored in plaintext. Ciphertext length reveals approximate
  wishlist size. Who joined and when is visible to every member. Per-user account records store
  room memberships with roles, action types and timestamps (activity items expire after 90 days
  via DynamoDB TTL), and the last unlock time and room, all in plaintext; the API returns them
  only to their owner, but the server and anyone who can read the table can see them. The web app
  also keeps a device-local list of recently opened exchanges in `localStorage` under
  `sealed-santa:exchanges:<sub>` (room id, name, status and last-opened time) so the home page can
  offer a way back; it is pruned when the room returns 403/404 and never contains wishlists,
  matches, passphrases or keys. Room pages poll `GET /rooms/{id}` every 12 seconds while visible
  so status and roster changes appear without a manual reload.
- **Invite links are bearer capabilities.** Anyone who obtains the room link before the draw
  can join, up to the member limit. There is no per-member invitation allowlist.
- **Client compromise breaks that user's secrecy.** XSS, a malicious browser extension or a
  compromised device can read the passphrase or the unwrapped key from memory while the user is
  unlocking. The Cognito SDK stores tokens in `localStorage`, so XSS can also act as the user
  for API calls, although without the passphrase it cannot decrypt a stolen envelope. The app
  keeps the passphrase and unwrapped key out of `localStorage` and `sessionStorage` and uses no
  third-party scripts.
- **Organizer availability and griefing.** The organizer can refuse to draw, or drop members
  after the draw. API throttling and reserved concurrency bound burst abuse, but an organizer can
  still perform repeated repairs over time; the API does not let them choose the new assignment
  or read targets.
- **Mutual swap avoidance is best effort.** With two members a mutual swap is unavoidable; with
  tight exclusions it may be unavoidable as well.
- **Shared results are out of scope.** A member can always show their passphrase or decrypted
  result to someone else.
- **Identity security is Cognito's.** Account password strength, email ownership, reset-code
  delivery and optional MFA are not extended by this design; MFA is not enabled, and refresh
  tokens live in browser `localStorage` for up to 7 days unless revoked. Forgot password uses
  Cognito's emailed reset code with its default expiry and throttling, and the app treats unknown
  or unconfirmed accounts as a successful reset request to avoid enumeration. Email delivery uses
  Cognito's default sender unless SES is configured separately.

## 5. Assumptions

- TLS protects all traffic between browsers, the Amplify-hosted Next.js server, API Gateway, the
  Lambdas, Cognito, KMS and DynamoDB.
- The Amplify Hosting deployment builds the reviewed repository and serves the same reviewed Next.js
  app that fronts the API.
- Browsers provide a secure random source through `crypto.subtle` and `crypto.getRandomValues`.
- Room ids and cryptographic nonces are generated from that random source.
- The deployed Lambda code is built from the reviewed, committed repository.
- Users choose passphrases that are not easily guessed offline.
- **Local development mode is not part of the deployed threat model.** Setting
  `NEXT_PUBLIC_SEALED_SANTA_LOCAL=true` uses in-memory storage, a fake KMS, auto-confirmed local
  accounts and HMAC session tokens stored in `localStorage`, with no Cognito, IAM or durable
  storage. Local forgot-password returns the reset code in the response so it can be shown on
  screen, and resetting a local password invalidates older local session tokens. It is for local
  testing only and must never be enabled on a deployed site. The app fails closed when Amplify
  Hosting build environment markers (`AWS_APP_ID`, `AWS_BRANCH`) are present, so a misconfigured
  Amplify build fails instead of deploying local auth.
