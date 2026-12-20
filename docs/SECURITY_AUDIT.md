# Sealed Santa security audit (Phase 1)

> **Status:** Phase 1 snapshot from 2026-12-19. All Medium findings and planned hardening fixes
> were implemented in Phase 2; see [section 13](#13-phase-2-resolution-status) for resolution
> status. The findings below are kept as the historical audit trail.

- Date: 2026-12-19 (snapshot)
- Scope: repository at `/mnt/d/Hackathons/WinterHacks`: shared `core/` and `crypto/`,
  `backend/` (handlers, repositories, KMS adapters, Lambda entry points), `web/` (Next.js App
  Router server app, same-origin BFF Route Handler, web lib and components), `template.yaml`,
  `amplify.yml`, `scripts/`, and `docs/`.
- Frameworks applied: OWASP Top 10 (2021), OWASP API Security Top 10 (2023), OWASP ASVS themes,
  and AWS serverless best practices.
- **Phase 1 is audit-only.** This document is the only file created in this phase. No application
  code, tests, templates, configs, or environment files were changed, no git commands were run,
  and nothing was deployed. All fixes below are proposals for Phase 2.
- The repository was concurrently being migrated to a Next.js server (SSR) app on Amplify Hosting
  with a same-origin `/api` BFF proxy during this audit. The findings below reflect the state
  observed at the snapshot above (`amplify.yml` points to `.next`, `template.yaml` has no HTTP API
  CORS config, `web/app/api/[...path]/route.ts` exists, and `docs/PROTOCOL.md`,
  `docs/THREAT_MODEL.md`, `docs/DEPLOY.md`, and `web/README.md` describe the SSR/BFF design).
  Re-check the exact lines before implementing Phase 2 because those files are still moving.

## 1. Executive summary

No **Critical** or **High** severity findings were identified in the current snapshot. The core
cryptography, authorization boundaries, handler-boundary validation, draw/repair logic, KMS key
policy principals, logging rules, and the new BFF allowlist are implemented carefully and are
covered by tests.

The main risks are **availability, integrity/concurrency, and hardening gaps**, not direct secret
disclosure:

1. **F-02 (Medium):** the draw search can be driven into exponential backtracking by one member's
   exclusions, causing the 29-second draw Lambda to time out and permanently blocking that room's
   draw (a member cannot be dropped before a draw completes).
2. **F-03 (Medium) and F-04 (Medium):** draw reads the room bundle with eventual consistency and
   commits without verifying that keys/preferences did not change between the read and the
   transaction. A member who saves keys or preferences just before or during a draw can lose their
   result (stale envelope sealed to an old key) or have their new wishlist/exclusions silently
   ignored.
3. **F-01 (Medium):** the Next.js app sets no CSP or security headers (`web/next.config.ts` has no
   `headers()` and no `poweredByHeader: false`). Cognito tokens live in browser `localStorage` and
   room ids are bearer capabilities in the URL, so CSP, `Referrer-Policy: no-referrer`, HSTS,
   frame-ancestors and Permissions-Policy are important defense in depth.
4. **F-05 (Medium):** the HTTP API has no throttling, route-level limits, or reserved concurrency;
   any authenticated user can drive KMS/DynamoDB/Lambda cost or contention.

Quick wins for Phase 2: F-06 (stream the BFF upstream response cap instead of buffering first),
F-07 (do not keep the freshly generated extractable private key in React state), F-09 (drop two
unused IAM actions), F-14 (align join idempotency race with the documented behaviour), and F-15
(remove stale `NEXT_PUBLIC_API_URL`/static-host copy and pin Node 22 for the Amplify build).

## 2. Scope, method, and verification performed

Read-only review of every backend handler, repository, KMS adapter, shared core/crypto module,
the BFF route handler, web API/auth/env libraries and primary components, `template.yaml`,
`amplify.yml`, `web/next.config.ts`, package manifests/lockfiles, `.gitignore`, and all docs.
Concurrent-worktree changes to the SSR/BFF migration were included in the review.

Checks run (all read-only; no repo mutation other than creating this document):

| Check | Result |
| --- | --- |
| `npm test` (root, Node 22.24.0 / npm 10.9.9) | 40 passed, 0 failed |
| `npm run typecheck` (root) | passed |
| `npm run typecheck` (`web/`) | passed |
| `npm run lint` (`web/`) | passed with no findings |
| `npm audit --omit=dev` (root) | 0 vulnerabilities |
| `npm audit` (root, full) | 1 moderate, dev-only: `esbuild` 0.24.2, GHSA-67mh-4wv8-2f99 (dev server request/response disclosure); fix is a breaking bump (0.28.2) |
| `npm audit --omit=dev` (`web/`) | 0 vulnerabilities |
| `npm audit` (`web/`, full) | 0 vulnerabilities |
| Dangerous-pattern grep over source/config/docs | Only `backend/log.ts:7` (`console.info` structured event log) and `scripts/inspect-table.ts:38,56,61` (`console.log` in the local CLI dumper). No matches in app source for `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, `document.write`, `localStorage`, `sessionStorage`, `document.cookie`, `TODO`/`FIXME`/`HACK`/`XXX`, or private-key/AWS-access-key patterns. Build artifacts under `web/.next` were excluded from the final grep. |
| Secret/config file scan | Only `web/.env.example` exists (empty values, no secrets). `.env`/`.env*.local`, `node_modules`, `.aws-sam`, `.next`, `out`, and `*.tsbuildinfo` are gitignored. No `.env` file found. |
| Env leakage check | No `SEALED_SANTA_API_URL` in `web/.next/static` or `web/out` bundles. Stale `web/out` (old static export, gitignored local artifact) still contains old `NEXT_PUBLIC_API_URL` strings. |

Note: `web/.next` and `web/out` exist locally as ignored build artifacts. `web/out` is a stale
artifact from an earlier static-export build and is not used by the current `amplify.yml`
(`baseDirectory: .next`); it should not be committed. The audit did not run a production build
(nothing was modified or deployed).

Resolved package versions from the lockfiles: `next` 16.5.3, `react`/`react-dom` 19.3.1,
`amazon-cognito-identity-js` 6.3.22, `eslint` 10.17.0, `tailwindcss` 4.3.3, `typescript` 5.9.3,
`tsx` 4.23.16, `esbuild` 0.24.2, `@aws-sdk/*` 3.1194.0.

## 3. Severity summary

| Severity | Count | Finding ids |
| --- | --- | --- |
| Critical | 0 | - |
| High | 0 | - |
| Medium | 5 | F-01, F-02, F-03, F-04, F-05 |
| Low | 12 | F-06 through F-17 |
| Info | 5 | F-18 through F-22 |
| Total | 22 | |

Deployment gating split:

- **Must fix before deploy** (the 5 Medium findings): F-01 through F-05.
- **Defense in depth / accepted risk** (Low): F-06 through F-17.
- **Informational / documented accepted limits**: F-18 through F-22.

None of the Medium findings is a direct confidentiality break of wishlists or assignments. They
are availability, integrity/consistency, and browser-hardening issues that are cheap to fix before
a public deploy.

## 4. Findings: must fix before deploy

### F-01: Missing security response headers and CSP on Next.js pages

- **Severity:** Medium
- **Category:** OWASP A05 Security Misconfiguration; ASVS V14.4, V8.1; API8 Security Misconfiguration
- **Location:** `web/next.config.ts:9-23` (no `headers()`), `web/app/layout.tsx:30-65` (pages),
  `web/app/api/[...path]/route.ts:16-19` (BFF responses only set `cache-control` and
  `x-content-type-options`)
- **What is wrong:** The Next.js config defines no `async headers()` and no `poweredByHeader:
  false`. Pages served by Amplify Hosting have no Content-Security-Policy, HSTS,
  Referrer-Policy, Permissions-Policy, frame-ancestors/X-Frame-Options, or explicit nosniff. The
  app uses `amazon-cognito-identity-js`, which stores Cognito tokens in `localStorage`, and room
  share links put the room id (a bearer invitation capability) in the query string
  (`/room?id=<roomId>`). The BFF JSON responses also lack a restrictive CSP/frame-ancestors.
- **Failure scenario:** There is no current HTML-injection sink: React escapes all user text and
  no `dangerouslySetInnerHTML`/`innerHTML` exists. But if a future component bug or a compromised
  dependency injects a script, it can read tokens from `localStorage` and call the same-origin
  `/api` endpoints as the user. Without `Referrer-Policy`, navigating from a room page to any
  external link (or a future third-party resource) can send the full URL including `?id=<roomId>`
  in the `Referer` header. Missing frame-ancestors allows clickjacking/UI-redress.
- **Concrete fix:**
  1. Add `poweredByHeader: false` and `async headers()` in `web/next.config.ts` for `/(.*)` with
     at least:
     - `Content-Security-Policy`: nonce-based script policy if implementing Next.js CSP with
       middleware/proxy (preferred), otherwise a baseline: `default-src 'self'; script-src 'self'
       'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self';
       connect-src 'self' https://cognito-idp.ap-south-1.amazonaws.com; object-src 'none';
       base-uri 'self'; form-action 'self'; frame-ancestors 'none'`. Note the browser talks
       directly to Cognito for SRP auth/refresh (THREAT_MODEL data flow), so `connect-src` must
       include the pool's region endpoint. Using `'unsafe-inline'` for scripts is a weaker
       baseline; nonce-based CSP is the goal.
     - `Strict-Transport-Security: max-age=31536000; includeSubDomains` (for custom domains; verify
       behavior on the shared `*.amplifyapp.com` domain).
     - `Referrer-Policy: no-referrer` (room id is a capability and sits in the query string).
     - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
       `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`.
  2. Add `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` and
     `referrer-policy: no-referrer` to BFF JSON responses in `BASE_HEADERS`.
  3. Update `docs/DEPLOY.md` with a post-deploy header verification step (`curl -I`).
- **Change type:** code/config (`web/next.config.ts`, optionally `web/middleware.ts`/proxy for
  nonce CSP, `web/app/api/[...path]/route.ts`) and docs (`docs/DEPLOY.md`).

### F-02: Unbounded backtracking search in draw and repair (member-triggerable timeout DoS)

- **Severity:** Medium (high availability impact for a room; requires a room member)
- **Category:** OWASP A04 Insecure Design; API4 Unrestricted Resource Consumption; API6
  Unrestricted Access to Sensitive Business Flows; ASVS V11/V2 business logic
- **Location:** `core/draw.ts:49-94` (`findAssignment`/`search`, no node or time budget),
  `core/repair.ts:166-215` (`findMatching`/`search`, no budget), called from
  `backend/handlers/draw.ts:51` and `backend/handlers/dropMember.ts:54-60`; Lambda timeout 29s in
  `template.yaml:352` (Draw) and `template.yaml:382` (Repair); no API throttling (F-05)
- **What is wrong:** Draw is a randomized DFS over givers and candidate receivers. With up to 30
  members and arbitrary symmetric exclusions supplied by any member, there is no deterministic
  upper bound on the number of search nodes. `draw` runs up to two such searches (swap-free pass,
  then swaps-allowed pass); `repair` runs a search for each pool size from 3 up to all remaining
  givers. Every Lambda invocation is capped only by the 29-second timeout.
- **Failure scenario:** A member joins an open room and submits 29 exclusions including every
  other member (allowed by `backend/validation.ts:128-147`). That member then has zero legal
  receivers, so no valid draw exists. The giver order is shuffled once per pass; when the
  blocking member is visited late, DFS explores an enormous number of partial matchings of the
  other 29 members before failing. The Draw Lambda hits its 29s timeout (or does massive CPU work
  first), the organizer gets 500/502 and cannot draw. Because `dropMember` only works after the
  room is drawn (`backend/handlers/dropMember.ts:31-33`), the organizer cannot remove the blocking
  member. The member can keep the room permanently undrawable, and organizer retries burn Lambda
  time (each Draw attempt decrypts all preferences and runs the search in a 512 MB Lambda).
  `repair` has the same unbounded search shape and can be slowed by adversarial exclusion sets
  among remaining members; no per-member leave endpoint exists.
- **Concrete fix:**
  1. Make feasibility polynomial: before randomized DFS, test whether a valid assignment exists
     using bipartite matching (e.g., Kuhn/Hopcroft-Karp) on the allowed giver-receiver graph; if
     no perfect matching exists, return `NoValidDrawError`/`RepairImpossibleError` immediately.
     For the two-cycle-free pass, either sample/repair with a bounded search or keep a bounded
     randomized search with fallback to the polynomial matching when the budget is exhausted.
  2. Add a deterministic node budget inside both `search` functions (for example 50k-200k
     recursive visits, counted in a shared counter passed through the search) and treat budget
     exhaustion as "no result for this pass" so the function terminates in bounded time. Never
     loop without a counter.
  3. Add unit tests with adversarial exclusion graphs: one member excludes all others, Hall-
     violating bipartite graphs, dense near-unique matchings at n = 30; assert bounded runtime and
     correct `NoValidDrawError`/`RepairImpossibleError`.
  4. Document the search step bound in `docs/PROTOCOL.md` sections 7 and 8, and keep the seeded
     RNG tests deterministic.
- **Change type:** code (`core/draw.ts`, `core/repair.ts`, handlers if errors change), tests
  (`core/draw.test.ts`, `core/repair.test.ts`), docs (`docs/PROTOCOL.md`).

### F-03: TOCTOU between draw bundle read and commit for keys and preferences

- **Severity:** Medium
- **Category:** OWASP A04 Insecure Design; API6 Unrestricted Access to Sensitive Business Flows;
  ASVS V11 business logic, V2/V4 concurrency
- **Location:** `backend/handlers/draw.ts:21-51` (bundle read and preference decryption) and
  `backend/handlers/draw.ts:69-104` (sealing and commit); `backend/handlers/putKeys.ts:20-32` and
  `backend/handlers/putPreferences.ts:20-44` (writes allowed while `open`); repository
  `backend/repository/dynamodb.ts:142-184` (writes only check room open + member exists) and
  `backend/repository/dynamodb.ts:209-247` (`commitDraw` checks assignment/envelopes absent, room
  open and `memberCount`, but not keys/preferences)
- **What is wrong:** During a draw the room remains `open` until the commit transaction, so a
  member may update keys or preferences after the draw handler has read the bundle but before
  `commitDraw` commits. The commit transaction does not assert that the key/preference items (or
  an input revision) are still what the handler read. `putKeys`/`putPreferences` and `commitDraw`
  both touch the room META item only via status/member count, so they serialize but the draw can
  still commit data computed from stale inputs.
- **Failure scenario:**
  - Key replacement race: member uploads a new keypair (new public key + wrapped private key)
    just after `getRoomBundle` read the old key. The draw seals that member's envelope to the old
    public key and commits. The member now only has the new wrapped private key (and the server
    returns that new wrapped key from `getResult`), so the envelope cannot be opened. The result
    is permanently lost for that member (self-inflicted or griefing by a member who wants to
    accuse the organizer).
  - Preference race: member changes wishlist or adds/removes an exclusion after the bundle read.
    The draw uses the old preferences: a newly added exclusion is ignored (the member is paired
    with someone they just excluded), or the old wishlist is sealed in the receiver's envelope
    while `hasPreferences` and stored data show the new one. The draw/commit is reported as
    successful, so the organizer has no way to know the draw used stale preferences.
  - Note: repair (`dropMember`) runs while status is `drawn`, and `putKeys`/`putPreferences` reject
    non-open rooms, so this particular race is a draw-time issue. Keeping the same input-revision
    guard in repair is still good defense in depth if status gating changes.
- **Concrete fix:** Version the mutable draw inputs.
  1. Add a numeric `inputRevision` attribute to the room META item (default `0` for old items via
     `if_not_exists`). In `putKeys` and `putPreferences` transactions, replace the META
     `ConditionCheck` with an `Update` that keeps `status = open` and increments `inputRevision`
     atomically (`SET inputRevision = if_not_exists(inputRevision, :zero) + :one`), alongside the
     member condition check and the key/preference `Put`.
  2. Return `inputRevision` from `getRoomBundle` (include it on the internal `Room` type; do not
     expose it in the public room view unless needed).
  3. In `commitDraw`, add `AND inputRevision = :expectedInputRevision` to the room update
     condition (in addition to `memberCount = :expectedMembers`, status `open`). A concurrent key
     or preference write then causes `commitDraw` to fail with 409 `conflict` instead of silently
     committing stale data. The client sees "room changed while this request was processed"; the
     organizer retries the draw.
  4. Alternative: condition-check every read keys/preferences item in the commit transaction.
     Prefer the revision because a 30-member room draws with 30 envelopes + assignment + room +
     up to 30 key + 30 pref conditions, which approaches DynamoDB's 100-item transaction limit.
  5. Add backend tests that interleave a repository hook between the bundle read and commit and
     assert a 409 conflict (not a stale success).
- **Change type:** code (`backend/repository/dynamodb.ts`, `backend/repository/items.ts`,
  `backend/room-state.ts`/types, `backend/handlers/draw.ts`, `backend/handlers/putKeys.ts`,
  `backend/handlers/putPreferences.ts`), tests (`backend/app.test.ts`), docs
  (`docs/PROTOCOL.md` data model and flows).

### F-04: Eventually consistent DynamoDB reads used for state and authorization decisions

- **Severity:** Medium
- **Category:** OWASP A04 Insecure Design; API1/API5 authorization correctness; ASVS V11
- **Location:** `backend/repository/dynamodb.ts:77-95` (`queryPartition` issues a default eventual
  `QueryCommand`), `backend/repository/dynamodb.ts:97-102` (`getItem` default eventual
  `GetCommand`), used by `getRoom`, `getMember`, `listMembers`, `getRoomBundle`; callers include
  `backend/handlers/createRoom.ts:42`, `joinRoom.ts:21-43`, `putPreferences.ts:32-44`,
  `draw.ts:21`, `dropMember.ts:23`, `getResult.ts:12`, `getRoom.ts:12-25`
- **What is wrong:** None of the repository reads request `ConsistentRead: true`. The single-table
  base-table `GetItem` and `Query` both support strongly consistent reads, but the code uses
  eventual consistency. Several handlers perform a write transaction and immediately read the
  bundle (createRoom, joinRoom), and draw reads preferences/keys that may have been written
  moments earlier. Eventual reads can return stale or in-progress-missed items.
- **Failure scenario:**
  - After `createRoom` commits, `getRoomBundle` can briefly return no bundle; the handler then
    throws `Room was not stored` and returns 500 even though the room exists (client retry may
    create duplicates or confuse the organizer).
  - After `joinRoom` commits, the immediate `getRoomBundle` can omit the new member; the UI shows
    the room without the caller until refreshed. A concurrently joined member can also be missed
    by `putPreferences`' `listMembers`, causing a valid exclusion to be rejected.
  - Immediately after a member saves a wishlist/exclusion or replaces keys, `draw` can read a
    stale bundle. The commit condition catches a changed `memberCount` (so a missed new member
    yields 409 keys_missing, retryable), but it does not catch stale keys/preferences, so the draw
    can silently use an empty/old wishlist or ignore a just-saved exclusion (compounds F-03). With
    `ConsistentRead: true` plus F-03's input revision this is closed.
  - `getResult`/`getRoom` immediately after a drop can briefly serve the removed member from a
    stale read (the removed member could read their old envelope during the staleness window).
- **Concrete fix:**
  1. Pass `ConsistentRead: true` in `GetCommand` (`getItem`) and `QueryCommand` (`queryPartition`).
     This works for the base table and the existing single-table queries; there are no GSIs.
     Cost is modest with on-demand billing at this scale (max 30 members per room).
  2. Keep the transaction conditions (and add the F-03 inputRevision condition); consistent reads
     remove the stale-read window while the conditions protect against races between read and
     commit.
  3. Add tests around write-then-read behavior; in production, CloudWatch can confirm no
     throttling from the 2x read capacity.
- **Change type:** code (`backend/repository/dynamodb.ts`), tests, docs note (data consistency
  in `docs/PROTOCOL.md` if desired).

### F-05: No HTTP API throttling, route-level limits, or reserved concurrency

- **Severity:** Medium (availability/cost abuse)
- **Category:** OWASP A05 Security Misconfiguration; API4 Unrestricted Resource Consumption; API6
  Unrestricted Access to Sensitive Business Flows; AWS serverless best practices (throttling,
  blast-radius limits)
- **Location:** `template.yaml:429-442` (`HttpApi` has only authorizer config; no
  `DefaultRouteSettings`/stage throttling or access log settings); Lambda definitions
  `template.yaml:233-427` have no `ReservedConcurrentExecutions`; BFF
  `web/app/api/[...path]/route.ts` has no rate limit
- **What is wrong:** The HTTP API uses account-level default throttles (very high for a demo) and
  no per-route throttling. Draw and Repair run at 512 MB with a 29-second timeout and up to 30
  sequential KMS Decrypt calls plus 30 RSA seals and a 4096-byte KMS Encrypt. Any authenticated
  user can call endpoints (and create their own rooms; the HTTP API endpoint is reachable
  directly with a valid Cognito token, independent of the BFF), so they can script expensive
  requests. There is no reserved concurrency to cap the blast radius to KMS, DynamoDB, or the
  account Lambda quota.
- **Failure scenario:** An attacker creates accounts (sign-up is open), creates a room with up to
  30 synthetic members, and repeatedly invokes draw/drop or sends large batches of authenticated
  PUT preference/key requests across rooms. This consumes KMS request quota, DynamoDB WCUs, and
  Lambda concurrency, slowing or failing legitimate draws and driving cost. Repeated `/draw` on an
  already-drawn room returns 409 quickly, but the attacker can create many fresh rooms or use
  `/rooms/{id}/join`, `/me/keys`, `/me/preferences` for steady load. Because the BFF is the only
  browser path, applying limits at API Gateway/Lambda protects both browser and direct API
  traffic.
- **Concrete fix:**
  1. On `HttpApi`, configure throttling. Verify the exact SAM property against current AWS SAM
     docs before deploying; `AWS::Serverless::HttpApi` supports `DefaultRouteSettings` (stage
     `defaultRouteSettings`) with `ThrottlingBurstLimit` and `ThrottlingRateLimit` (for example
     burst 50, rate 20 for a hackathon demo, tuned for expected 30-person rooms), plus route-
     specific lower limits for `POST /rooms/{id}/draw` and `POST /rooms/{id}/members/{sub}/drop`
     if supported (or configure stage `RouteSettings` via a raw CloudFormation stage resource if
     SAM route settings are not available in the deployed SAM version). State this uncertainty in
     the PR description and verify with `sam validate` / a test deploy.
  2. Add `ReservedConcurrentExecutions` (for example 2-5) on Draw and Repair functions, and
     optionally a low ceiling on Result/Keys/Preferences/Rooms, so bursts do not exhaust the
     account concurrency pool. Pick values after checking other workloads in the account.
  3. Consider a WAF rate-based rule on the API Gateway stage for unauthenticated/global floods
     (optional for demo; AWS WAF has cost).
  4. Add CloudWatch alarms for Lambda errors/timeouts/throttles and API 4xx/5xx rates (see F-17).
  5. Document the limits and the organizer availability limit in `docs/DEPLOY.md` and
     `docs/THREAT_MODEL.md`.
- **Change type:** template (`template.yaml`), ops docs (`docs/DEPLOY.md`,
  `docs/THREAT_MODEL.md`).

## 5. Findings: defense in depth / accepted risk (Low)

### F-06: BFF response cap is applied after buffering the whole upstream body; loose content-type handling

- **Severity:** Low
- **Category:** OWASP API10 Unsafe Consumption of APIs; API4; ASVS V5/V13
- **Location:** `web/app/api/[...path]/route.ts:221-237` (`await upstream.arrayBuffer()`, then
  `byteLength > MAX_RESPONSE_BYTES`), `web/app/api/[...path]/route.ts:184-196` and `230-234`
  (`contentType.toLowerCase().includes("application/json")`)
- **What is wrong:** `MAX_RESPONSE_BYTES` (256 KB) is checked only after `arrayBuffer()` has
  buffered the entire upstream response in memory. A misbehaving/compromised upstream or future
  route returning a huge body is read fully before the 502 is returned. Also:
  - `Content-Type` validation uses `.includes("application/json")`, which accepts odd values like
    `text/plain; x=application/json`;
  - an upstream non-JSON content type has its raw bytes returned with status preserved and
    labelled `text/plain` instead of being rejected;
  - upstream `Content-Length` is not pre-checked.
  The client never renders responses as HTML (`text/plain` + `nosniff`, and the browser client
  parses JSON itself), so this is defense in depth rather than an injection.
- **Failure scenario:** A malicious or buggy upstream returns a multi-hundred-MB body; the Node
  runtime on Amplify Hosting buffers it before rejecting, increasing memory/CPU use. A future
  upstream route returning non-JSON (for example an API Gateway HTML/error page) is relayed raw
  with `text/plain`; the browser client falls back to a generic error, so user impact is minor.
- **Concrete fix:** Check `upstream.headers.get("content-length")` before reading; read
  `upstream.body` through a reader that cancels and returns 502 as soon as the running total
  exceeds `MAX_RESPONSE_BYTES`; validate the media type strictly by parsing the first `;` segment
  and comparing to `application/json` (and accept only JSON or explicit 204); reject non-JSON
  responses with 502 `bad_upstream_response`. Keep `cache-control: no-store` and
  `x-content-type-options: nosniff`.
- **Change type:** code (`web/app/api/[...path]/route.ts`), tests for the route handler (currently
  no BFF unit tests).

### F-07: Freshly generated extractable private key retained in React state after key upload

- **Severity:** Low (spec/protocol mismatch and defense-in-depth weakening)
- **Category:** OWASP A02 Cryptographic Failures; ASVS V6/V8
- **Location:** `crypto/keys.ts:43-55` (`generateKeyPair` creates the private key with
  `extractable: true`), `web/components/KeySetup.tsx:52-57, 189-195` (passes the generated
  extractable `privateKey` to `onKeysSaved`), `web/components/RoomClient.tsx:139, 189-195`
  (stores it as `unlockedKey`); compare `docs/PROTOCOL.md:100-127` (private key extractable only
  long enough to export it; unwrapped key must be non-extractable)
- **What is wrong:** After saving keys, the `KeySetup` component hands the original generated
  `CryptoKey` (created with `extractable: true`) to `RoomSession` as the unlocked session key.
  It is reused to open the result envelope without re-entering the passphrase. The unwrap path
  (`unwrapPrivateKey`) correctly returns a non-extractable decrypt-only key, but the key-save
  path bypasses that guarantee. The protocol document says the private key should be extractable
  only long enough to export it.
- **Failure scenario:** An XSS, browser extension, or bug that can execute in the origin can call
  `crypto.subtle.exportKey("pkcs8", unlockedKey)` and exfiltrate the raw room private key for
  offline use, including decrypting future repaired envelopes; with only a non-extractable key
  the attacker could still use the key while the tab is open but could not export the long-term
  key. This requires an active client compromise (already covered as an honest limit), so
  severity is Low, but it contradicts the documented guarantee.
- **Concrete fix:** After wrapping/uploading, import the PKCS#8 bytes as a non-extractable
  `decrypt`-only key and pass that to `onKeysSaved`. E.g. add a helper in `crypto/keys.ts` that
  wraps a provided PKCS#8 buffer and returns `{wrappedPrivateKey, privateKey}` where
  `privateKey` is imported with `extractable: false`; or call `unwrapPrivateKey(wrappedPrivateKey,
  passphrase)` (already in memory; note the second PBKDF2 cost) and discard the generated
  extractable key. Update `docs/PROTOCOL.md` section 5.1 and tests (`crypto/keys.test.ts`) to
  assert the returned key has `extractable === false`.
- **Change type:** code (`crypto/keys.ts`, `web/components/KeySetup.tsx`,
  `web/components/RoomClient.tsx`), tests, docs (`docs/PROTOCOL.md`).

### F-08: Cognito user pool/client hardening not configured

- **Severity:** Low
- **Category:** OWASP A05/A07; API2 Broken Authentication; ASVS V2/V3
- **Location:** `template.yaml:6-29` (`UserPool` has only username/auto-verify/password policy;
  `UserPoolClient` has no explicit token-revocation, refresh-token rotation/validity, or session
  settings)
- **What is wrong:** The pool has no `DeletionProtection`, no MFA configuration, no threat-
  protection/advanced-security add-ons, and no schema constraints beyond email sign-in. The app
  client does not explicitly set `EnableTokenRevocation`, `RefreshTokenRotation`/validity,
  `AuthSessionValidity`, or token validity units. Codeword defaults matter here: refresh tokens
  are long-lived (default 30 days unless configured) and tokens live in browser `localStorage`,
  so a stolen refresh token is usable for a long time. `PreventUserExistenceErrors: ENABLED`,
  SRP-only explicit flows, no client secret, and the password policy (min 8, upper/lower/number)
  are good.
- **Failure scenario:** Credential stuffing or a stolen token from client compromise can be used
  for longer than necessary; without MFA/threat protection, compromised passwords are not
  additionally challenged; accidental stack deletion removes the user pool. This is typical for a
  hackathon demo, and identity security is documented as Cognito's responsibility in
  `docs/THREAT_MODEL.md:112-113`.
- **Concrete fix:**
  1. Verify current CloudFormation support in `ap-south-1` before adding properties. Set
     `DeletionProtection: ACTIVE` on `AWS::Cognito::UserPool`; set explicit client settings such as
     `EnableTokenRevocation: true` (verify default/regional support), shorter `RefreshTokenValidity`
     (for example 7 days) with `TokenValidityUnits`, and `AuthSessionValidity` (for example 5
     minutes) if the web SDK flow tolerates it.
  2. Consider `UserPoolAddOns: { AdvancedSecurityMode: ... }` (verify pricing/feature availability
     in `ap-south-1`) and `MfaConfiguration: OPTIONAL` with TOTP support in the UI as a later
     enhancement; if MFA is not added, keep it as an explicit accepted risk in THREAT_MODEL.
  3. Document the chosen token lifetimes in `docs/DEPLOY.md` and threat model.
- **Change type:** template (`template.yaml`), optional web UI for MFA, docs.

### F-09: RoomsRole grants unused DynamoDB write actions

- **Severity:** Low
- **Category:** OWASP A05; API5/least privilege; AWS serverless IAM best practice
- **Location:** `template.yaml:109-116` (`RoomsRole` grants `dynamodb:PutItem` and
  `dynamodb:UpdateItem`; repository only uses `GetItem`, `Query`, `TransactWriteItems` for the
  rooms Lambda; `backend/repository/dynamodb.ts:123-207`)
- **What is wrong:** `PutItem` and `UpdateItem` are not called anywhere in the repository
  (writes use `TransactWriteItems`). Extra IAM actions widen the policy if the Lambda is later
  compromised or code changes. Other roles (`KeysRole`, `PreferencesRole`, `DrawRole`,
  `RepairRole`, `ResultRole`) match the actual calls they make (verified against
  `backend/repository/dynamodb.ts` and handler imports), and all table policies scope to the
  table ARN, not `*`.
- **Failure scenario:** If an attacker gains code execution in the Rooms Lambda, they can call
  standalone `PutItem`/`UpdateItem` in addition to transactional writes, increasing the blast
  radius unnecessarily (no confidentiality gain beyond what TransactWriteItems already allows,
  but removes least-privilege tightness).
- **Concrete fix:** Remove `dynamodb:PutItem` and `dynamodb:UpdateItem` from the `RoomsTableAccess`
  statement. Re-run a build/deploy in a non-production stack to confirm no `AccessDenied`.
- **Change type:** template (`template.yaml`).

### F-10: Envelope validation gaps and unbound AES-GCM AAD

- **Severity:** Low
- **Category:** OWASP A02 Cryptographic Failures; API3; ASVS V6
- **Location:** `crypto/envelope.ts:13` (`ENVELOPE_AAD` is a constant string),
  `crypto/envelope.ts:53-58, 95-99` (AES-GCM AAD not bound to room/giver/version),
  `crypto/envelope.ts:139-178` (`validateEnvelope` parses `wrappedKey` base64 but discards it
  without checking decoded length; no upper bound on `ciphertext`), `crypto/envelope.ts:119-137`
  (`validatePayload` checks types and exact field set but not string length upper bounds)
- **What is wrong:** Every envelope's AES-GCM AAD is the same constant
  `sealed-santa:envelope:v1`. The envelope is also RSA-wrapped to the giver's public key, so
  cross-user substitution fails cryptographically, and the UI generates a fresh keypair per room
  per member (`web/components/KeySetup.tsx:53`). However, binding room id/giver sub/payload
  version into the AAD (or context) would make cross-room/cross-version replay impossible even if
  a key were reused. Validation also accepts an arbitrarily large `ciphertext` (up to the BFF's
  256 KB cap) and does not verify that `wrappedKey` decodes to a 256-byte RSA-2048 ciphertext
  before attempting RSA decrypt; payload strings have no client-side length cap. `openEnvelope`
  error messages distinguish RSA failure vs AES-GCM failure vs bad payload (local display only,
  no remote oracle).
- **Failure scenario:** A compromised server could replay an old/other-room envelope; without
  key reuse this fails RSA/GCM auth, and with per-room keys it cannot decrypt. A malicious server
  can send a large ciphertext causing avoidable client work, or an overlong receiverName/wishlist
  displayed in the result panel (React escapes HTML but can be UI-spoofed; BFF cap bounds it).
- **Concrete fix:** Include a canonical domain separator plus `roomId`, `giverSub`, and
  `payload.version` in the AES-GCM AAD (and update `sealEnvelope`/`openEnvelope` signatures, all
  callers, tests, and `docs/PROTOCOL.md` section 5.2). In `validateEnvelope`, assert
  `base64ToBytes(wrappedKey).length === 256` and cap `ciphertext` (for example <= 4096 bytes,
  consistent with max wishlist/budget/receiverName serialized size) and cap `iv` exactly 12 (it
  already does). In `validatePayload`, cap `receiverName` (40), `budget` (40), `wishlist` (500
  code points / 2000 bytes) to match server validation. Add tamper/replay tests.
- **Change type:** code (`crypto/envelope.ts`, `backend/handlers/draw.ts`,
  `backend/handlers/dropMember.ts`, `web/components/ResultPanel.tsx`), tests, docs
  (`docs/PROTOCOL.md`).

### F-11: Passphrase strength is only recommended, not enforced

- **Severity:** Low
- **Category:** OWASP A02/A07; ASVS V2.1/V6
- **Location:** `web/lib/room-types.ts:143-151` (`validatePassphrase` only rejects empty and
  mismatch), `web/components/KeySetup.tsx:42-47, 99, 160-165` (12-char recommendation warning
  only), `crypto/keys.ts:71-74` (accepts any non-empty passphrase)
- **What is wrong:** A user can save keys with a one-character passphrase. PBKDF2-SHA256 with
  600,000 iterations slows offline guessing but a trivial passphrase is still immediately brute-
  forced if the wrapped key leaks (table export/snapshot, or an attacker with table access). The
  threat model documents offline guessing as an honest limit, and recommends a long passphrase,
  but the app only warns.
- **Failure scenario:** An attacker obtains the table (or wrapped private key) and brute-forces
  a weak passphrase offline; with a 1-6 character passphrase this succeeds quickly despite 600k
  iterations. Not remotely exploitable through the API.
- **Concrete fix:** Enforce a minimum passphrase length in `validatePassphrase` (for example 12
  characters, matching `LIMITS.passphraseRecommended`); keep the warning for short/weak patterns
  and optionally add a simple strength hint. Keep the passphrase client-side only. Update
  `docs/PROTOCOL.md` section 5.1 limits and `docs/THREAT_MODEL.md` wording.
- **Change type:** code (`web/lib/room-types.ts`, `web/components/KeySetup.tsx`), docs.

### F-12: Wishlist accepts control and bidi characters

- **Severity:** Low
- **Category:** OWASP A03/A04 (input validation); ASVS V5.1
- **Location:** `backend/validation.ts:109-153` (`validatePreferencesBody` checks length and
  exclusions but never tests `wishlist` against `CONTROL_CHARS`), compare
  `backend/validation.ts:61-63, 86-88` (control-char rejection for room name/display name/budget)
- **What is wrong:** `displayName`, `roomName`, and `budget` reject `[\u0000-\u001f\u007f]`, but
  `wishlist` allows arbitrary control characters and Unicode bidi overrides. React escapes HTML
  and renders the wishlist as text (`web/components/ResultPanel.tsx:154-157`), so this is not
  XSS, but invisible/bidi characters can make a wishlist appear different from what it is
  (visual spoofing in the recipient's result) or include terminal/control noise.
- **Failure scenario:** A giver writes a wishlist containing RTL/LTR override characters to
  misrepresent the displayed text (for example disguise an item or add deceptive text) to the
  person who drew them; or includes control characters that render oddly in the result card.
  Requires the recipient to read the wishlist in the app; social-engineering impact only.
- **Concrete fix:** Reject C0/C1 control characters in `wishlist` (allow `\n` and `\t` if
  multiline wishlists are intended) and optionally reject Unicode bidi control characters
  (`U+202A`-`U+202E`, `U+2066`-`U+2069`) in text fields. Mirror the check in client-side
  `validateWishlist` (`web/lib/room-types.ts:132-141`) and document in `docs/PROTOCOL.md` limits
  table. Add tests in `backend/app.test.ts`.
- **Change type:** code (`backend/validation.ts`, `web/lib/room-types.ts`), tests, docs.

### F-13: KMS key policy relies on code to supply encryption context (no policy condition)

- **Severity:** Low
- **Category:** OWASP A05; ASVS V6/V14; AWS serverless least-privilege defense in depth
- **Location:** `template.yaml:74-90` (`EncryptPreferencesAndAssignments` and
  `DecryptAssignments` statements have no condition on encryption context), code context in
  `backend/room-state.ts:18-24`
- **What is wrong:** The key policy correctly limits `kms:Encrypt` to Preferences/Draw/Repair and
  `kms:Decrypt` to Draw/Repair, but it does not require an encryption context in KMS calls. The
  Lambda code always passes `{roomId, memberSub}` or `{roomId, memberSub: "@assignment"}`
  (`backend/room-state.ts:18-24`, `backend/kms/aws.ts:11-37`), so KMS ciphertexts are context-
  bound in practice. If a future code bug called KMS with no or a guessable context, the key
  policy would allow it.
- **Failure scenario:** A future regression (e.g., an encrypt/decrypt call with missing context,
  or a new handler reusing the key without context) would not be blocked at the KMS policy layer.
  Current code is not vulnerable; this is defense in depth.
- **Concrete fix:** Add policy conditions to the Encrypt/Decrypt statements requiring the
  context keys used by the protocol, e.g. `Null: {"kms:EncryptionContext:roomId": "false"}` and
  `Null: {"kms:EncryptionContext:memberSub": "false"}` on the statements (or separate statements
  per role with exact expected values if feasible; note Encrypt receives roomId/memberSub values
  of the member or `@assignment`). Verify exact KMS condition key syntax against AWS KMS docs and
  test with `sam deploy` to a scratch stack before relying on it. Update
  `docs/PROTOCOL.md` section 5.3.
- **Change type:** template (`template.yaml`), docs.

### F-14: Concurrent duplicate join returns 409 conflict instead of documented idempotent 200

- **Severity:** Low
- **Category:** API design / protocol consistency; ASVS V11
- **Location:** `backend/handlers/joinRoom.ts:26-36` (read existing member, then
  `repository.joinRoom`), `backend/repository/dynamodb.ts:186-207` (transaction has
  `attribute_not_exists(PK)` on the member item); compare `docs/PROTOCOL.md:82` ("Idempotent for
  an existing member; 409 when drawn or full")
- **What is wrong:** Sequential repeat calls by an existing member return 200 with the room view
  because the pre-read sees the member. If the same user sends two concurrent first-time joins,
  both can pass the read, the first transaction succeeds, and the second fails the
  `attribute_not_exists` condition, which maps to `ConditionalCheckFailedError` and then 409
  `conflict` (not 200 and not a documented "already joined" condition). Client retry is safe but
  the protocol claims idempotency.
- **Failure scenario:** A double-click or network retry on join shows "The room changed while
  this request was processed" instead of the room; the user retries. Low UX/ correctness impact.
- **Concrete fix:** Either catch `ConditionalCheckFailedError` in `joinRoomHandler`, re-read the
  member with a consistent read, and if the caller is now a member return the room view 200
  (true idempotency), or update `docs/PROTOCOL.md:82` to document the concurrent 409 and that
  the client should retry. Prefer the handler fix; add a test for the concurrent path.
- **Change type:** code (`backend/handlers/joinRoom.ts`), tests, docs.

### F-15: Stale UI copy/comments after SSR migration, and no Node 22 pin for the web build

- **Severity:** Low
- **Category:** OWASP A05/API9 Improper Inventory Management; docs/config sync
- **Location:** `web/components/RoomClient.tsx:98` and `web/components/HomeClient.tsx:85`
  (unconfigured message tells users `NEXT_PUBLIC_API_URL` was not set; that env var no longer
  exists), `web/app/room/page.tsx:21` ("Static export renders /room once"), 
  `web/components/ServerVisibilityPanel.tsx:11` ("static host running the code"), 
  `web/package.json:1-28` (no `engines` field), `amplify.yml:7-8` (`npm ci` without a Node
  version selection)
- **What is wrong:** The SSR/BFF migration updated `docs/DEPLOY.md`, `docs/PROTOCOL.md`,
  `docs/THREAT_MODEL.md`, `web/README.md`, `amplify.yml`, and `template.yaml`, but some UI copy
  and comments still describe the old static export and the removed `NEXT_PUBLIC_API_URL`. The
  web package has no Node version pin, while the project requires Node 22 and Next 16 has its own
  minimum; Amplify Hosting's default build-image Node version may differ from 22 and can change.
- **Failure scenario:** When web env config is missing, users are told to set a variable that no
  longer exists, making misconfiguration harder to diagnose. A different Amplify build-image Node
  version could break the build or produce an unverified runtime. This is a docs/maintenance
  risk, not a direct vulnerability.
- **Concrete fix:** Update the two unconfigured messages to mention server-side
  `SEALED_SANTA_API_URL` plus `NEXT_PUBLIC_USER_POOL_ID` and `NEXT_PUBLIC_CLIENT_ID`; update the
  `/room` comment and `ServerVisibilityPanel` wording to the Next.js server on Amplify Hosting;
  add `"engines": { "node": ">=22" }` to `web/package.json` and/or `.nvmrc`/`nvm use 22` in the
  Amplify preBuild build spec (verify Amplify build-image support for your chosen mechanism
  before deploying). Remove any local stale `web/out` artifact before creating the repository, and
  confirm it is not committed. Keep docs in sync if any other stale copy appears.
- **Change type:** code (UI copy/comment), config (`web/package.json`, `amplify.yml`/`.nvmrc`),
  docs.

### F-16: Dev-only esbuild advisory in root lockfile

- **Severity:** Low
- **Category:** OWASP A06 Vulnerable and Outdated Components; supply chain
- **Location:** root `package.json:22` (`esbuild: ^0.24.0`), root `package-lock.json` (resolved
  0.24.2); `npm audit` full reports GHSA-67mh-4wv8-2f99 (esbuild <=0.24.2, moderate: a dev server
  allows any website to send requests and read responses). `npm audit --omit=dev` is clean; `web`
  audits are clean full and prod.
- **What is wrong:** The local esbuild used by SAM `sam build` and tsx tooling is affected. It is
  a devDependency and not shipped in Lambda bundles or the web app, and the advisory concerns
  the esbuild dev server, which this repo does not expose.
- **Failure scenario:** Only if a developer runs an affected esbuild dev server and visits an
  untrusted website concurrently could local dev-server responses leak. Production Lambda/runtime
  is unaffected.
- **Concrete fix:** Upgrade esbuild to a fixed version (for example 0.25+/0.28.2; the audit
  suggested 0.28.2 via a breaking `npm audit fix --force`) in a dedicated Phase 2 change, verify
  `sam build` and `npm test`, and keep lockfile changes reviewed. Add `npm audit --omit=dev` (and
  optionally full audit reporting) to local/CI checks. Document the dev-only nature in the
  dependency note.
- **Change type:** dependency/config (`package.json`, `package-lock.json`), docs/CI.

### F-17: No DynamoDB PITR/deletion protection, API access logs, or CloudWatch alarms

- **Severity:** Low
- **Category:** OWASP A05/A09; AWS serverless operational best practices
- **Location:** `template.yaml:31-44` (`Table` has no `PointInTimeRecoverySpecification`, no
  `DeletionPolicy`/`UpdateReplacePolicy`), `template.yaml:429-442` (`HttpApi` has no
  `AccessLogSettings` or `DefaultRouteSettings` detailed metrics), Lambda functions have no
  alarms (CloudWatch Logs exist via `AWSLambdaBasicExecutionRole`)
- **What is wrong:** The table stores only ciphertext, so PITR/deletion protection is an
  availability/recovery control, not a confidentiality one, but accidental deletion or a bad
  repair loses rooms. There are no API Gateway access logs or alarms on Lambda errors/timeouts
  (Lambda 500s are logged as `request_failed` with event/errorName but nobody is notified).
- **Failure scenario:** Operator error or a bug corrupts/deletes room data with no restore path;
  a DoS (F-02/F-05) or spike is invisible until users complain. Logging must stay privacy-
  preserving: never log bodies, tokens, or plaintext; API Gateway access logs should use a
  minimal format (request id, route, status, latency and time; no interpolated error message)
  and avoid Authorization headers and query strings (paths contain room ids/member subs, which
  are metadata already visible to members).
- **Concrete fix:** Add `PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true }`
  and consider `DeletionPolicy: Retain`/`UpdateReplacePolicy: Retain` (note demo teardown
  implications: `sam delete` may leave the table unless retention is adjusted; document in
  `docs/DEPLOY.md`). Add CloudWatch alarms on Draw/Repair Lambda Errors/Timeouts/Throttles and
  API 5xx. Optionally add an API Gateway access log group with a safe JSON format (no
  `$context.authorizer`, no request body/headers, no query string). Verify exact SAM property
  support before deploying.
- **Change type:** template (`template.yaml`), docs (`docs/DEPLOY.md`, `docs/THREAT_MODEL.md`).

## 6. Findings: informational / accepted risks (Info)

### F-18: Room existence oracle (404 vs 403) and sign-up email enumeration

- **Severity:** Info
- **Category:** OWASP A01/A07; API1/API2
- **Location:** `backend/handlers/getRoom.ts:12-19`, `backend/handlers/getResult.ts:12-19`,
  `backend/handlers/draw.ts:21-28`, `backend/handlers/dropMember.ts:23-30`,
  `backend/handlers/joinRoom.ts:21-33` (404 `room_not_found` for unknown room, 403 for
  non-member of an existing room); `web/lib/auth.ts:88-89` (`UsernameExistsException` message
  reveals an account exists for the email on sign-up); `template.yaml:29`
  (`PreventUserExistenceErrors: ENABLED` protects sign-in only)
- **Description:** An authenticated caller probing a known room id can distinguish existing vs
  non-existing rooms (404 vs 403), and sign-up reveals whether an email is registered. Room ids
  are 128-bit random (22 base64url chars) and serve as invite capabilities, so guessing is
  infeasible; sign-in deliberately maps `UserNotFound` and `NotAuthorized` to the same
  "Incorrect email or password." message (`web/lib/auth.ts:64-82`).
- **Scenario / fix (optional):** If existence hiding matters, return a uniform 403/404 for
  authenticated non-members and a neutral "check your email" sign-up response; otherwise accept
  and document. No action required for the current threat model.

### F-19: Cognito tokens stored in `localStorage` by the client SDK

- **Severity:** Info (documented accepted risk)
- **Category:** OWASP A07/A02; API2; ASVS V3/V8
- **Location:** `web/lib/auth.ts:42-45, 110-138, 192-225` (uses `amazon-cognito-identity-js`
  default storage; no custom storage configured); `docs/THREAT_MODEL.md:99-104, 112-113`;
  `web/README.md:71-78`
- **Description:** The SDK stores ID/access/refresh tokens in `localStorage`, so any XSS can
  steal tokens and act as the user for API calls (without the passphrase it cannot decrypt a
  stolen envelope). The app's own code never writes secrets/passphrases to storage, and the
  threat model states this honestly. Mitigate with F-01 (CSP/headers), keep dependencies patched
  (F-16/audit), and consider BFF-issued HttpOnly `SameSite` session cookies or a different token
  storage strategy as a future architectural change (would require CSRF protections because
  cookies become ambient credentials). Accepted risk for Phase 2 unless tokens move server-side.

### F-20: Direct API Gateway endpoint remains publicly reachable (BFF is not a network boundary)

- **Severity:** Info
- **Category:** OWASP API9/API8; AWS serverless architecture note
- **Location:** `template.yaml:429-442` (public HTTP API endpoint), `docs/DEPLOY.md:75-151`
  (API URL kept server-side by the BFF), `web/app/api/[...path]/route.ts` (allowlist, body cap)
- **Description:** The BFF hides the API URL from the browser bundle and strict-limits what the
  browser can send, but the `execute-api` endpoint is internet-reachable if someone learns or
  guesses the URL. That is acceptable because every route is protected by the Cognito JWT
  authorizer and handler-level authorization/validation; there are no non-API routes exposed.
  Direct calls can bypass the BFF's 32 KB request cap (HTTP API payload limit is 10 MB), but
  `backend/http.ts:44-65` caps decoded JSON at 16,384 characters and validates all fields, so
  memory impact is bounded; direct callers still face API Gateway throttling once F-05 is fixed.
  No CORS configuration means browsers cannot read cross-origin direct API responses (though a
  server-side script with a valid token can call it). Do not treat hiding the URL as a security
  control; keep handler authorization as the boundary.

### F-21: `scripts/inspect-table.ts` prints all item data to stdout

- **Severity:** Info
- **Category:** Operational hygiene; data handling
- **Location:** `scripts/inspect-table.ts:47-61` (`console.log(JSON.stringify(item, null, 2))`,
  scans whole table)
- **Description:** The demo script intentionally dumps every item to show only ciphertexts,
  wrapped private keys, envelopes and metadata. It never sees plaintext, but wrapped private
  keys and ciphertexts in terminal scrollback/screenshots enable offline passphrase attacks
  (F-11) and sharing full room metadata. Keep its use local, never run it in CI or with logs
  shipped to a shared system, and avoid sharing raw output publicly during demos without noting
  wrapped keys are present. No code change required; optionally add a summary mode.

### F-22: Local ignored build artifacts and stale static-export output

- **Severity:** Info
- **Category:** Supply chain / repo hygiene
- **Location:** `web/.next`, `web/out`, `web/tsconfig.tsbuildinfo` (present locally; ignored by
  root `.gitignore` and `web/.gitignore`), root `.gitignore:1-8`, `web/.gitignore:17-42`
- **Description:** Ignored build artifacts exist locally. `web/out` is from the previous static-
  export build and contains old `NEXT_PUBLIC_API_URL` references; current `amplify.yml` uses
  `.next`. No repo `.git` metadata was present to verify index contents; the ignore rules cover
  `.next/`, `out/`, `node_modules`, `.aws-sam/`, `.env*` (except `.env.example`) and
  `*.tsbuildinfo`. Before creating/pushing the repository, delete local `web/out` (and optionally
  `.next`) and run `git status --ignored` after init to confirm no environment/build artifacts
  are staged. `web/.env.example` contains only empty placeholders.

## 7. Verified good controls

These controls were checked against the code and are working as intended (except where a finding
above identifies a gap).

### 7.1 Authentication, authorization, and object-level access

- Every HTTP API route uses the Cognito JWT authorizer (`template.yaml:429-442` default
  authorizer; every route also explicitly sets `Authorizer: CognitoAuthorizer`). The caller's
  `sub` comes only from verified claims (`backend/http.ts:28-34`, pattern
  `^[A-Za-z0-9_-]{1,64}$`), never from a body or query.
- Membership and organizer checks at the handler boundary:
  - `getRoom`: member only (`backend/handlers/getRoom.ts:12-19`).
  - `joinRoom`: open room, capacity < 30, existing member allowed (`joinRoom.ts:21-37`; conditional
    transaction at `backend/repository/dynamodb.ts:186-207`).
  - `putKeys` / `putPreferences`: member only, open room only (`putKeys.ts:20-30`,
    `putPreferences.ts:20-31`).
  - `draw`: organizer only, open only, >= 2 members, every member has keys (`draw.ts:21-39`).
  - `dropMember`: organizer only, drawn only, target must be another member, at least 2 remain
    (`dropMember.ts:23-46`); `k = 3` is fixed in code (`dropMember.ts:59`), never client-supplied.
  - `getResult`: member only, drawn only, returns only the caller's own envelope and wrapped
    private key (`getResult.ts:12-34`).
- Public views never include keys, ciphertexts, preferences, envelopes, or assignment
  (`backend/room-state.ts:39-54`). There is no endpoint that returns another member's envelope,
  keys, or preferences (BOLA/IDOR checked across all eight routes).
- Dropped member's member, keys, preferences, and envelope items are deleted in the same
  transaction as the repair (`backend/repository/dynamodb.ts:271-294`), and the removed member's
  organizer check is rejected if the organizer tries to drop themselves
  (`dropMember.ts:34-36`).
- `createRoom` generates a 128-bit random room id (16 bytes base64url, 22 chars) using
  `crypto.getRandomValues` and validates its shape (`backend/runtime.ts:21-25`,
  `backend/handlers/createRoom.ts:22-25`); room ids and member subs are strict allowlisted
  patterns (`backend/validation.ts:10-11, 35-51`).

### 7.2 Input validation, injection, and prototype pollution

- JSON bodies are parsed only, rejected if non-object or over 16,384 chars, and unexpected fields
  are rejected by `assertAllowedFields` (`backend/http.ts:44-65`, `backend/validation.ts:18-33`).
  JSON.parse creates own data properties; a body containing `__proto__` or `constructor` is
  rejected as an unexpected field, and no object spread/merge into prototypes occurs. Decrypted
  assignments are iterated with `Object.entries` into a `Map` (`backend/room-state.ts:96-119`).
- Path parameters, names, display names, budget, wishlist code points and UTF-8 bytes,
  exclusions (count, pattern, self, current member, duplicates), and serialized KMS plaintext
  limits (<= 4096 bytes) are validated before storage or KMS calls (`backend/validation.ts:10-153`,
  `backend/room-state.ts:56-66`). Wishlist control characters are the exception noted in F-12.
- Rejected inputs throw authored 4xx `HttpError`s; parse errors do not leak data
  (`backend/http.ts:52-63, 70-94`).
- No `eval`, `new Function`, `innerHTML`, `dangerouslySetInnerHTML`, or `document.write` in
  application source; React escapes displayed text (including wishlists with
  `whitespace-pre-wrap`). No injection sink was found.
- DynamoDB uses SDK expression attribute names/values and key construction from validated ids
  (`backend/repository/dynamodb.ts`; no string-built filter expressions).

### 7.3 Cryptography and key handling

- RSA-OAEP 2048-bit, public exponent 65537, SHA-256 enforced; uploaded public JWK must have exact
  fields `{alg, e, kty, n, use}`, no private parameters, 256-byte modulus with high bit set
  (`crypto/keys.ts:124-153`). `validateKeysBody` rejects extra fields and invalid blobs
  (`backend/validation.ts:92-107`).
- Private key wrapping: PBKDF2-SHA256, 600,000 iterations, 16-byte random salt, AES-256-GCM with
  fresh 12-byte IV and AAD `sealed-santa:keywrap:v1`; wrapped blob has exact fields, fixed KDF
  and iteration count, salt/IV lengths, ciphertext non-empty <= 2048 bytes, JSON <= 4096 bytes
  (`crypto/keys.ts:71-122, 158-205`). Unwrap imports the PKCS#8 key as `extractable: false`,
  usage `decrypt` (`crypto/keys.ts:115-121`); wrong passphrase/tamper fails GCM without telling
  which check failed.
- Envelope: fresh 32-byte AES-256-GCM key and fresh 12-byte IV per envelope; payload is exact
  four fields; AES-GCM authenticated; AES key wrapped with RSA-OAEP-256 to giver's public key;
  `openEnvelope` validates envelope structure and payload after decrypt (`crypto/envelope.ts:35-
  178`). Gaps are F-10.
- Strict base64/base64url parsing and fatal UTF-8 decode (`crypto/base64.ts:1-42`).
- KMS: single symmetric key with rotation enabled (`template.yaml:49-50`); encryption context
  binds preferences to `{roomId, memberSub}` and assignment to
  `{roomId, memberSub: "@assignment"}` (`backend/room-state.ts:18-24`); ciphertext moved between
  rooms/members fails decrypt. Key policy grants Encrypt only to Preferences/Draw/Repair roles
  and Decrypt only to Draw/Repair roles; Result/Keys/Rooms roles have no KMS permissions
  (`template.yaml:74-90`). Key policy context-condition gap is F-13.
- Production randomness is WebCrypto only (`core/rng.ts:27-37`, `backend/runtime.ts:31`); seeded
  RNG is used only in tests/scripts. No plaintext, passphrase, private key, or token is persisted
  by application code or written to logs (`backend/log.ts:1-8`, handler log calls).
- Draw/repair core invariants: valid permutation, no self-gifts, symmetric excluded pairs
  (`core/constraints.ts:42-62`), two passes to avoid two-cycles when possible (`core/draw.ts:33-
  43`), repair k >= 2 enforced (`core/repair.ts:52-55`), dropout's exclusions removed, pool widens
  one giver at a time, changed-giver detection and version bump (`dropMember.ts:72-107`).
  Existing tests cover constraints, drop/repair validity across seeds, and malformed/tampered
  envelope/key rejection; all 40 tests pass.
- `docs/PROTOCOL.md`, `docs/THREAT_MODEL.md`, and code agree on the core crypto parameters and
  honest limits, with the exceptions noted in F-07 (extractable key retained), F-10 (envelope
  AAD/length validation), and F-14 (concurrent join idempotency).

### 7.4 Transactions and concurrency (existing protections)

- All multi-item writes are single DynamoDB transactions with conditions:
  - `createRoom`: room + organizer member created atomically with `attribute_not_exists`
    (`dynamodb.ts:123-140`).
  - `joinRoom`: member `attribute_not_exists`, room `status = open` and `memberCount < max`
    (`dynamodb.ts:186-207`).
  - `putKeys` / `putPreferences`: room open and member exists condition checks before Put
    (`dynamodb.ts:142-184`).
  - `commitDraw`: assignment absent, envelopes absent, room open and member count matches read
    (`dynamodb.ts:209-247`).
  - `commitRepair`: assignment/envelopes exist, room drawn and version matches read; removed
    member + items deleted in same transaction (`dynamodb.ts:249-312`).
- `ConditionalCheckFailedException`/`TransactionCanceledException` map to a 409 `conflict`
  response rather than a 500 or silent overwrite (`backend/repository/dynamodb.ts:50-61`,
  `backend/http.ts:81-86`).
- Remaining consistency gaps are F-03 and F-04.

### 7.5 Error handling and logging

- Unexpected errors return a generic 500 `internal_error`; only authored `HttpError` messages are
  returned to clients; no stack traces or SDK messages are sent (`backend/http.ts:67-94`).
- Lambda logs contain only event names and ids (`roomId`, `version`, request name, error name).
  No request bodies, tokens, keys, preference plaintext, or envelope payloads are logged. Every
  handler uses `withHttpErrors` and explicit `logEvent` calls; `forge`/debug logging was not
  found in application code. The only other console output is the local CLI `inspect-table`
  script (F-21).
- Backend JSON responses set `cache-control: no-store` (`backend/http.ts:7-10, 20-25`); the BFF
  does not log requests or responses (no console/log statements in `route.ts`).

### 7.6 Frontend and BFF hygiene

- No passphrase, confirmation passphrase, or private key is written to `localStorage`,
  `sessionStorage`, cookies, the URL, or logs by application source (grep verified). The only
  storage use comes from the Cognito SDK's default token storage (documented F-19). Passphrase
  state is cleared on success/lock (`KeySetup.tsx:58-59`, `ResultPanel.tsx:105-110`); the
  in-memory key is scoped to `RoomSession` keyed by `${user.sub}:${roomId}` and cleared on lock,
  sign-out, or account/room change (`RoomClient.tsx:123-124, 189-208`). The generated key being
  extractable is F-07.
- Browser fetches go only to same-origin `/api/...` with an explicit `Authorization: Bearer`
  header, `cache: "no-store"`, and `credentials: "omit"` (`web/lib/api.ts:46-64`). The API URL is
  server-only (`web/lib/env.ts:1-18`, `web/.env.example:6-9`, `SEALED_SANTA_API_URL` only read in
  `web/app/api/[...path]/route.ts:88-108`); a grep of `.next/static` found no `SEALED_SANTA_API_URL`.
- The BFF route (`web/app/api/[...path]/route.ts`) implements an exact 8-route method/path
  allowlist, requires a well-formed Bearer header before any upstream call, forwards only
  `Authorization` and `Content-Type: application/json`, caps request bodies via streaming at
  32 KB, validates the upstream URL as an `https://` origin (plain `http://` only for
  localhost/127.0.0.1/[::1] dev), rejects credentials/path/query/hash in the base URL, uses
  `redirect: "manual"`, `cache: "no-store"`, and a 40-second `AbortSignal.timeout`, adds no CORS
  headers, and emits `cache-control: no-store` and `x-content-type-options: nosniff` on every
  response. Gaps are F-01 (page headers/CSP) and F-06 (response cap buffering/content-type).
  Detailed requirement checklist is section 8.
- `template.yaml:429-442` has no CORS configuration and the HTTP API has a default authorizer;
  `amplify.yml` builds the Next.js server output (`.next`) with `appRoot: web`; `web/.env.example`
  contains only empty examples; Cognito client is public (no secret), SRP/refresh flows only,
  `PreventUserExistenceErrors: ENABLED`, password policy min 8 with upper/lower/number
  (`template.yaml:6-29`).

### 7.7 Secrets, dependency, and repository hygiene

- No hardcoded secrets, AWS access keys, private keys, or real endpoints in source, docs,
  `template.yaml`, `amplify.yml`, or `web/.env.example`. Only `web/.env.example` exists among
  env files; real `.env*` files are gitignored (root `.gitignore:3-4`, `web/.gitignore:33-35`).
- Root and web lockfiles exist; `amplify.yml` uses `npm ci`; Node 22 is used for verification;
  web full audit is clean; root production audit is clean (dev-only esbuild advisory is F-16).
- `scripts/inspect-table.ts` reads the table with the operator's AWS credentials by design and
  only prints stored data (ciphertexts/metadata), never decrypts (F-21 operational note).

### 7.8 Documentation honesty and sync status

- `docs/THREAT_MODEL.md` candidly lists the real limits: plaintext in Lambda/KMS during draw and
  repair, the Amplify Next.js server/BFF as trusted server path seeing tokens and bodies, forged
  results by a malicious server, offline passphrase guessing, no recovery, probabilistic repair
  (~1 in 3 with k = 3 when all matchings valid), no rollback protection, visible metadata,
  bearer invite links, XSS/localStorage risk, organizer availability, best-effort swap avoidance,
  shared results, and Cognito-owned identity security (`THREAT_MODEL.md:62-124`). Code review
  confirms these claims, including the organizer having no KMS decrypt permission and the API
  never returning another member's envelope; `PROTOCOL.md` and `DEPLOY.md` were updated to the
  SSR/BFF design (App Router on Amplify `WEB_COMPUTE`, `SEALED_SANTA_API_URL`, no CORS, `.next`
  artifact). Minor sync gaps are F-15 (UI copy), F-07 (extractable key note), F-10 (envelope
  context), and F-14 (idempotency wording).

## 8. Requirements for the new Next BFF proxy

The BFF at `web/app/api/[...path]/route.ts` is the browser's only path to the backend. The
following requirements were derived from the threat model and verified against the current
implementation. Status values: **Met**, **Partial/Gap** (linked finding), or **Recommendation**
(not strictly required but advised).

| # | Requirement | Detail | Current status |
| --- | --- | --- | --- |
| BFF-1 | Exact route allowlist (method + path shape) | Only these 8 routes may reach upstream: `POST /rooms`; `POST /rooms/{id}/join`; `GET /rooms/{id}`; `PUT /rooms/{id}/me/keys`; `PUT /rooms/{id}/me/preferences`; `POST /rooms/{id}/draw`; `POST /rooms/{id}/members/{sub}/drop`; `GET /rooms/{id}/me/result`. `{id}` matches `^[A-Za-z0-9_-]{22}$`, `{sub}` matches `^[A-Za-z0-9_-]{1,64}$`. Anything else gets 404 without an upstream call; other methods get 405 with `Allow`. | **Met**: `route.ts:8-14, 35-86, 160-172`. No literal/path traversal or empty segments; URL rebuilt with `encodeURIComponent` (`route.ts:80-86, 165-172`). |
| BFF-2 | No open proxy / SSRF | Upstream origin only from server-only `SEALED_SANTA_API_URL`; must be `https://` (plain `http://` allowed only for localhost/127.0.0.1/[::1] dev), no username/password, no path beyond `/`, no query, no hash; redirects not followed; upstream path is only the allowlisted, encoded path. | **Met**: `route.ts:88-108, 206-213`. `SEALED_SANTA_API_URL` is read only server-side; `.env.example` documents server-only; grep found no env var in `.next/static`. |
| BFF-3 | Bearer authentication required | Requests missing an `Authorization: Bearer <token>` header, malformed header, empty header, or header > 16,384 chars get 401 before any upstream call. Downstream Cognito JWT authorizer verifies the token's signature/claims. BFF does not perform its own token verification (not a trust boundary). | **Met**: `route.ts:10-11, 110-116, 173-176`. Verified `getCallerSub` only uses verified claims. |
| BFF-4 | Header allowlist | Forward only the caller's `Authorization` header and, for requests with bodies, `Content-Type: application/json`. Drop cookies, `Host`, `Origin`, `X-Forwarded-*`, etc. Only safe response headers returned (`content-type` mapped to JSON or plain text; `cache-control`, `x-content-type-options`). No `Set-Cookie`, `Location`, or arbitrary upstream headers forwarded. | **Met**: `route.ts:182-202, 230-237`. Request without body sends only `authorization`. |
| BFF-5 | Request body cap | Requests with a body must declare `application/json`, are bounded to 32 KB with a streaming read that cancels on overflow and returns 413; Content-Length > cap is rejected without reading. Routes without bodies forward no body. | **Met** for size and streaming cap: `route.ts:118-157, 182-202`. **Gap F-06**: content-type match uses `.includes("application/json")`; tighten to exact media type. |
| BFF-6 | Upstream response cap | Upstream responses over 256 KB must be rejected with 502 `bad_upstream_response`; 204 returns empty body; status/body relayed unchanged otherwise. | **Partial/Gap F-06**: cap exists (`route.ts:221-237`) but is checked only after `await upstream.arrayBuffer()`, which buffers the full body first. Pre-check `Content-Length` and stream-read with a running cap; cancel and return 502 at overflow. Reject non-JSON upstream content types instead of relaying arbitrary bytes as `text/plain`. |
| BFF-7 | Timeout | Upstream fetch must have a hard timeout, comfortably longer than the upstream Lambda max (29s) and shorter than Amplify request limits; timeout/DNS/network errors return generic 502 `upstream_unavailable` without leaking details. | **Met**: 40,000 ms `AbortSignal.timeout` (`route.ts:14, 204-216`). Catch-all returns generic 502. |
| BFF-8 | No logging of tokens/bodies/plaintext | BFF must not log headers, Authorization tokens, request/response bodies, keys, preferences, or error details; errors generic. | **Met**: no `console.*` or logging in `route.ts`; 502 messages generic. |
| BFF-9 | No CORS headers; API Gateway has no CORS | BFF must not add `Access-Control-Allow-*` or reflect `Origin`; API Gateway must have no CORS configuration. Browser uses same-origin `/api` only. | **Met**: `route.ts:16-19, 46-51, 234-237` set no CORS headers; `template.yaml:429-442` has no `CorsConfiguration`; `docs/PROTOCOL.md:280-311` and `docs/THREAT_MODEL.md:29-38` match. |
| BFF-10 | Cache behaviour | Route handler is always dynamic, responses `cache-control: no-store` (including errors and 204), upstream fetch `cache: "no-store"`, browser fetch `cache: "no-store"`. No caching of tokens/results/envelopes at CDN/Next layers. | **Met**: `route.ts:6, 16-19, 46-51, 210, 218-219, 234-237`; `web/lib/api.ts:58-64`. `dynamic = "force-dynamic"` and Node runtime (`route.ts:5-6`). |
| BFF-11 | Security headers / CSP | BFF responses: `x-content-type-options: nosniff`, `cache-control: no-store`, plus restrictively `content-security-policy: default-src 'none'; frame-ancestors 'none'` and `referrer-policy: no-referrer`. App pages served by the Next.js server need CSP, HSTS, Referrer-Policy (`no-referrer` because room id is in the URL query), Permissions-Policy, frame-ancestors, `poweredByHeader: false`. | **Partial/Gap F-01**: BFF has no-store + nosniff; no CSP/frame-ancestors; pages have no security headers/CSP in `web/next.config.ts`. |
| BFF-12 | CSRF resistance | No ambient cookie credentials: browser sends explicit `Authorization: Bearer` header from JS (`localStorage`), `credentials: "omit"`; no cookies set/forwarded by BFF; cross-site HTML forms cannot attach an Authorization header, and without CORS headers a cross-origin fetch cannot read/attach custom headers after preflight. Keep `credentials: "omit"` and never introduce cookie-based auth without adding CSRF tokens (`SameSite`, Origin/Sec-Fetch-Site checks). | **Met**: `web/lib/api.ts:46-64`; `route.ts:199-202`; no `Set-Cookie`; no CORS. Note: any future cookie session changes this requirement. |
| BFF-13 | Error handling and response trust | Upstream non-2xx status/body relayed only as JSON/text; client parses JSON itself and validates response shapes before use (`asRoomView`, `asVersionResponse`, `asResultResponse` in `web/lib/room-types.ts:68-97`; cryptographic validation on `openEnvelope`). Upstream errors must not be rendered as HTML. | **Partial**: JSON/text only + client parsing is good; **F-06** recommends rejecting non-JSON upstream bodies with 502 and tightening media-type parsing. Client shape validators are intentionally minimal but crypto/envelope validation exists in `openEnvelope`. |
| BFF-14 | Abuse/rate limiting | BFF has no rate limit; API Gateway/Lambda throttling and reserved concurrency should bound abuse (BFF is stateless across Amplify compute instances, so serverless limits belong at API Gateway/Lambda). | **Gap F-05**: no API Gateway throttling or reserved concurrency in `template.yaml`; no WAF. |
| BFF-15 | Deployment correctness | Amplify must run the Next.js server build as `WEB_COMPUTE`, not a static export: `amplify.yml` uses `appRoot: web`, `baseDirectory: .next`; deploy docs list server-only `SEALED_SANTA_API_URL` and public build-time `NEXT_PUBLIC_*`; verify build log compiles `/api/[...path]` as server code; no API URL in browser bundle. | **Met in config/docs**: `amplify.yml:1-19`, `docs/DEPLOY.md:75-151`, `web/next.config.ts:7-23`; verify on first real deploy because Amplify's published docs may lag Next 16 support (DEPLOY notes this). Node 22 pin gap is F-15. |

### BFF design summary (required properties in one place)

1. **Paths + methods:** exact allowlist of the eight routes and their methods only (BFF-1); no
   dynamic catch-all forwarding, no path normalization tricks, no query strings forwarded.
2. **Authentication:** Bearer required before upstream (BFF-3); BFF does not trust or parse the
   token; downstream Cognito authorizer verifies it; caller identity always comes from verified
   JWT claims on the Lambda side.
3. **SSRF/open proxy:** upstream base from server-only env, validated `https://` origin (dev
   localhost `http://` exception), no redirects, no user-controlled host, encoded path segments
   only (BFF-2).
4. **Headers:** allowlist only `Authorization` (+ `Content-Type: application/json` with body)
   (BFF-4); no cookies or forwarded incoming headers; response headers mapped to a safe set.
5. **Caps:** 32 KB request streaming cap (413) and 256 KB response cap (502) with streaming
   enforcement; hard 40s timeout generic 502 (BFF-5/6/7).
6. **Logging:** none for tokens/headers/bodies/plaintext; generic errors (BFF-8).
7. **CORS/CSRF:** no CORS headers anywhere; API Gateway has no CORS; explicit Authorization
   header + `credentials: omit` instead of cookies (BFF-9/12).
8. **Caching:** always dynamic, `cache-control: no-store` on every response, upstream/browser
   fetch `no-store` (BFF-10).
9. **Security headers/CSP:** BFF `nosniff` + no-store + restrictive CSP; Next.js pages get CSP,
   HSTS, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `frame-ancestors 'none'`,
   `poweredByHeader: false` (BFF-11, F-01). Do not weaken the CSP to accommodate the Next.js
   build without review: use nonces where possible; `connect-src` must allow the Cognito regional
   endpoint because auth is browser-to-Cognito.
10. **Abuse limits:** API Gateway throttling, reserved concurrency, WAF/alarms (BFF-14, F-05).
11. **Deploy checks:** `WEB_COMPUTE`, `.next`, server-only env not in browser bundle (BFF-15).

## 9. OWASP / ASVS / AWS serverless mapping

| Framework | Item | Findings / status |
| --- | --- | --- |
| OWASP Top 10 2021 | A01 Broken Access Control | Verified: JWT-authorizer, handler membership/organizer checks, own-result only, no IDOR/BOLA; Info F-18 existence oracle. |
| OWASP Top 10 2021 | A02 Cryptographic Failures | Verified strong RSA-2048-OAEP/PBKDF2-600k/AES-256-GCM/KMS context; F-07 extractable key retained, F-10 envelope AAD/validation, F-11 passphrase minimum. |
| OWASP Top 10 2021 | A03 Injection | Verified: field allowlists, JSON-only parsing, DynamoDB expression values, no DOM HTML sinks/prototype pollution paths; F-12 wishlist control characters (visual spoofing, not injection). |
| OWASP Top 10 2021 | A04 Insecure Design | F-02 backtracking DoS, F-03 TOCTOU, F-04 eventual reads; repair privacy limits documented honestly. |
| OWASP Top 10 2021 | A05 Security Misconfiguration | F-01 missing headers/CSP, F-05 no throttling, F-08 Cognito hardening, F-09 unused IAM actions, F-17 no PITR/logging/alarms; CORS removed and BFF allowlist good. |
| OWASP Top 10 2021 | A06 Vulnerable and Outdated Components | Root full audit has 1 moderate dev-only esbuild advisory (F-16); web audits clean; lockfiles present. |
| OWASP Top 10 2021 | A07 Identification and Authentication Failures | Cognito SRP, public client, PreventUserExistenceErrors, sign-in error normalization; F-08 token/MFA hardening, F-19 localStorage tokens accepted. |
| OWASP Top 10 2021 | A08 Software and Data Integrity Failures | `npm ci` lockfiles, reviewed Amplify build; BFF SSRF/redirect controls; trust in hosting account documented; F-16 dev dependency. |
| OWASP Top 10 2021 | A09 Security Logging and Monitoring Failures | Handlers log event names/ids only, generic errors, no secrets; F-17 no alarms/API access logs. |
| OWASP Top 10 2021 | A10 SSRF | BFF SSRF protections verified (BFF-2); no other server-side fetching. |
| OWASP API Top 10 2023 | API1 BOLA | Verified all object access checked against caller sub; own-result only; F-04 stale read authz consistency. |
| OWASP API Top 10 2023 | API2 Broken Authentication | Cognito JWT authorizer default on all routes; F-08, F-19. |
| OWASP API Top 10 2023 | API3 Broken Object Property Level Authorization | `buildRoomView` strips keys/ciphertexts/preferences; `assertAllowedFields` rejects extra props; `getResult` returns only caller's own envelope+wrapped key. |
| OWASP API Top 10 2023 | API4 Unrestricted Resource Consumption | F-02 search DoS, F-05 no throttling/concurrency caps, F-06 BFF response buffered before cap; request body caps (BFF 32 KB, Lambda 16 KB chars), caps on wishlist/members/exclusions present. |
| OWASP API Top 10 2023 | API5 BFLA | Organizer-only draw/drop enforced from JWT; no admin routes; F-09 least privilege cleanup. |
| OWASP API Top 10 2023 | API6 Unrestricted Access to Sensitive Business Flows | Draw/drop require organizer; no per-room join allowlist or throttle (accepted F-05); F-02/F-03 affect draw flow. |
| OWASP API Top 10 2023 | API7 SSRF | Verified BFF controls; no URL input from users. |
| OWASP API Top 10 2023 | API8 Security Misconfiguration | F-01, F-05, F-08, F-17; CORS omitted everywhere; default authorizer set. |
| OWASP API Top 10 2023 | API9 Improper Inventory Management | Eight routes, BFF allowlist, PROTOCOL §4, template events, and handler map agree; F-15 stale UI copy/comments; stale ignored `web/out` local artifact (F-22). |
| OWASP API Top 10 2023 | API10 Unsafe Consumption of APIs | BFF limits upstream methods/paths/headers/timeouts/redirects and no-store; F-06 response cap/content-type; client validates payloads used by crypto. |
| ASVS themes | V1 architecture, V2 auth, V3 sessions, V4 access control, V5 validation, V6 crypto, V7 errors/logging, V8 data protection, V9 comms, V10 code, V11 business logic, V12 resources, V13 API, V14 config | Covered above; main gaps: V14 headers/CSP (F-01), V11 concurrency/business logic (F-02/F-03/F-04), V2/V3 Cognito hardening (F-08), V5 wishlist control chars (F-12), V6 key extractability/envelope context (F-07/F-10/F-11/F-13). |
| AWS serverless best practices | Least privilege IAM, per-function roles, KMS key policy, single table, conditional transactions, no secrets in env, server-only config, timeouts/memory sized, runtime Node 22, managed TLS, no CORS, lockfiles, Lambda structured logs, graceful errors | Mostly met. Gaps: F-09 unused IAM actions, F-05 no API throttling/reserved concurrency, F-13 no KMS context policy condition, F-17 no PITR/deletion protection/API access logs/alarms, F-16 dev dependency bump. |

## 10. Prioritized remediation plan (Phase 2)

Phase 1 produced only this audit. Apply fixes in the order below, each with tests and docs, then
re-run `npm test`, `npm run typecheck`, `cd web && npm run typecheck && npm run lint`, and a
production build (`cd web && npm run build`) before deploying.

### Priority 0 - before public deploy (all Medium findings + trivial quick wins)

1. **F-02 (core draw/repair bounded search):** add polynomial feasibility check and/or node
   budget to `findAssignment` and `findMatching`; add adversarial exclusion tests at n = 30;
   update `PROTOCOL.md` §7/§8. (Highest functional risk: single-member room draw DoS.)
2. **F-03 + F-04 (draw consistency):** add `ConsistentRead: true` to repository Get/Query;
   add `inputRevision` to room META, increment in `putKeys`/`putPreferences` transactions, and
   condition `commitDraw` on it; add interleaving tests. Retest draw/join/create flows.
3. **F-01 (headers/CSP):** add `next.config.ts` headers and `poweredByHeader: false`, BFF
   response CSP/no-referrer, nonce-based CSP if feasible; document verification in DEPLOY.
4. **F-05 (abuse limits):** add API Gateway throttling (`DefaultRouteSettings`/route throttling;
   verify SAM/CloudFormation property support first) and `ReservedConcurrentExecutions` for
   Draw/Repair; add basic CloudWatch alarms; document.
5. **Trivial quick wins:** F-06 (stream upstream response cap and strict content-type), F-07
   (non-extractable session key after key save), F-14 (join conflict idempotency or doc
   alignment), F-15 (stale env/static-host UI copy; Node 22 pin).

### Priority 1 - hardening and operational readiness (Low findings)

6. **F-09 (IAM):** remove unused `dynamodb:PutItem`/`UpdateItem` from `RoomsRole`; verify with a
   scratch deploy.
7. **F-10 + F-11 + F-13 (crypto/key policy):** bind envelope AAD/context to room/giver/version,
   add envelope length/payload caps, enforce minimum passphrase length (update PROTOCOL §5.1/5.2
   and THREAT_MODEL), and add KMS encryption-context conditions to the key policy after verifying
   KMS condition syntax.
8. **F-12 (wishlist text):** reject control/bidi characters in wishlist and mirror client-side;
   update PROTOCOL limits and tests.
9. **F-08 (Cognito):** add deletion protection, explicit token revocation/validity settings,
   evaluate threat protection/MFA options and document accepted limits.
10. **F-17 (recovery/observability):** add PITR, consider table `Retain` deletion policy
    (reconcile with demo teardown instructions), add CloudWatch alarms and optional minimal API
    access logs (no bodies/tokens/query strings).
11. **F-16 (supply chain):** upgrade esbuild to a fixed version, re-run `sam build`/tests, add
    `npm audit --omit=dev` to checks; keep lockfiles reviewed.

### Priority 2 - informational / accepted risks

12. F-18 (existence oracle), F-19 (localStorage tokens), F-20 (public API endpoint), F-21
    (inspect-table output handling), F-22 (local ignored artifacts) - no immediate code change
    required; keep documented in `docs/THREAT_MODEL.md` and `docs/DEPLOY.md`. Revisit token
    storage or MFA only if deployment scope grows beyond a demo.

## 11. Audit limitations and out-of-scope

- This was a static source/config/docs review plus local read-only test/typecheck/lint/audit
  commands. No live AWS deployment, IAM policy simulation, penetration test, browser DAST, or
  load test was run. No git repository metadata was present, so commit history, ignored-file
  index status, and remote secret scanning were not verified; local ignored artifacts exist
  (F-22).
- No production build, deploy, or environment variable file was modified or created. The report
  reflects the concurrent SSR/BFF migration snapshot; because other agents were editing files
  during the audit, re-read changed files before applying Phase 2 patches.
- AWS property names/behaviour noted as "verify" (SAM throttling/route settings, KMS condition
  keys, Cognito token-revocation/threat-protection properties, Amplify Node version pinning and
  Next.js 16 SSR support on Amplify Hosting) must be confirmed against current AWS documentation
  before deployment, per repository rules.
- The threat model's intentional limits remain accepted unless Phase 2 changes them: Lambda/KMS
  see plaintext during draw and repair; a malicious/comprised AWS account, Amplify host, or
  deployed Lambda can alter results, capture tokens, or forge envelopes; a forgotten passphrase
  cannot be recovered; repair privacy is probabilistic; metadata is visible; invite links are
  bearer capabilities.

## 12. Phase 1 deliverable status

Only `docs/SECURITY_AUDIT.md` was created in this phase. No code, template, config, test, or
environment file was edited; no git commits/pushes/init were performed and nothing was deployed.
All Phase 2 code/doc/template changes are pending as listed in section 10.


## 13. Phase 2 resolution status

Phase 2 implemented the Medium findings and the defense-in-depth fixes in code, template and
docs. Status at the end of Phase 2:

| Finding | Status | Where / notes |
| --- | --- | --- |
| F-01 Headers/CSP | Done | `web/next.config.ts` sets CSP, HSTS, `no-referrer`, nosniff, X-Frame-Options and Permissions-Policy with `poweredByHeader: false`; BFF adds CSP/no-referrer/no-store/nosniff; `docs/DEPLOY.md` section 2.1 has post-deploy `curl -I` checks. CSP keeps `'unsafe-inline'` for Next hydration/styles; nonce-based tightening remains optional follow-up. |
| F-02 Draw/repair backtracking DoS | Done | Polynomial feasibility matching + bounded MRV search (`MAX_SEARCH_NODES`) with matching fallback in `core/draw.ts`, `core/repair.ts`; regression tests for dense/infeasible graphs. |
| F-03 TOCTOU draw commit | Done | `inputRevision` read consistently and checked in draw/repair transactions; conflict tests added. |
| F-04 Eventual reads | Done | Consistent reads on room bundle Get/Query; concurrent join handles duplicate transaction idempotently. |
| F-05 Throttling/concurrency | Done | `HttpApi` default throttling burst 50/rate 20, draw/drop burst 5/rate 2, detailed metrics, safe access logs; alarms added. Per-function reserved concurrency was removed from `template.yaml` before deployment to fit the demo account's Lambda concurrency quota; API Gateway throttling remains. WAF accepted as out of scope for demo. |
| F-06 BFF response cap/content-type | Done | Streaming cap 256 KB with cancellation, Content-Length precheck, strict `application/json` request media type, JSON/plain-text upstream allowlist and JSON validation; tests in `web/lib/bff-proxy.test.ts`. |
| F-07 Extractable key retained | Done | `wrapPrivateKeyForSession` returns a fresh non-extractable decrypt key; `KeySetup` discards the generated extractable private key after upload and only stores the session key in memory. |
| F-08 Cognito hardening | Done (MFA accepted risk) | `DeletionProtection: ACTIVE`, `EnableTokenRevocation: true`, explicit 1-hour ID/access tokens, 7-day refresh tokens with units, 5-minute `AuthSessionValidity`, `Retain` policies; sign-out clears cached tokens even if revocation fails. MFA and Cognito advanced security are documented as not enabled in `docs/THREAT_MODEL.md`. |
| F-09 Unused RoomsRole actions | Corrected | The original Phase 2 fix granted only `dynamodb:TransactWriteItems`, which is not how DynamoDB authorizes transactions: AWS checks the underlying item actions (`PutItem`, `UpdateItem`, `DeleteItem`, `ConditionCheckItem`) for each item in a `TransactWriteItems` request. A pre-deployment review replaced it with exact per-role item actions: Rooms `GetItem, Query, PutItem, UpdateItem`; Keys and Preferences add `ConditionCheckItem`; Draw `Query, PutItem, UpdateItem`; Repair adds `DeleteItem`; Result `Query` only. No live AWS deployment had exercised the policies. |
| F-10 Envelope validation/AAD | Done | Context-bound AAD `["sealed-santa:envelope:v1", roomId, giverSub, version]` in seal/open; stricter envelope/payload validation; result response includes version and ResultPanel verifies binding. After a repair, ResultPanel compares the envelope version against a fresh result fetch so unchanged givers keep their result and changed givers are hidden until reopened. |
| F-11 Passphrase strength | Done | 12-character minimum enforced in `crypto/keys.ts` and web validation/UI; tests updated. |
| F-12 Wishlist control/bidi chars | Done | Shared validator rejects control, bidi and direction-format characters in single-line fields and wishlists (including U+061C, U+200E and U+200F; wishlists allow tab/newline/carriage return only); UI maps to plain-language errors; tests added. |
| F-13 KMS key policy context condition | Done | Encrypt/Decrypt statements require non-null `kms:EncryptionContext:roomId` and `kms:EncryptionContext:memberSub`; template validates with `sam validate --lint`. |
| F-14 Duplicate join race | Done | Documented idempotent join behavior aligned with transaction/catch handling; test added. |
| F-15 Stale copy/Node pin | Done | Removed stale `NEXT_PUBLIC_API_URL`/static-host/static-export copy; `.nvmrc` and `web/.nvmrc` pin Node 22, `web/package.json` engines >=22, `amplify.yml` runs `nvm use 22`; deploy docs updated. Amplify Next.js 16 support still verified on first real deploy. |
| F-16 esbuild advisory | Done | Root devDependency bumped to `esbuild@^0.28.2` (resolved 0.28.2); `npm audit` clean; tests pass and `sam build` passes with root `node_modules/.bin` on `PATH`. |
| F-17 PITR/logs/alarms | Done | DynamoDB PITR enabled, table, user pool and KMS key use `Retain` deletion policies; API access log group with privacy-preserving JSON format (no unescaped error message field) and 14-day retention; alarms for Draw/Repair errors, throttles, timeouts, API 4xx and 5xx with optional `AlertEmail` SNS subscription; deploy/teardown notes updated. |
| F-18 Room existence oracle | Accepted | Documented Info risk; responses normalized where practical, no change to 404/403 semantics. |
| F-19 Tokens in localStorage | Accepted, mitigated | Token lifetimes shortened (1-hour ID/access, 7-day refresh) and refresh-token revocation called on sign-out (F-08), CSP added (F-01). The JWT authorizer does not check revocation, so an exposed ID token remains valid until expiry; HttpOnly BFF cookies and a revocation-checking authorizer remain future work. |
| F-20 Direct API endpoint | Accepted, mitigated | Still JWT-protected with no CORS; now throttled and concurrency-capped. |
| F-21 inspect-table script | Accepted | Local operator script only; never logs plaintext/decrypts; usage documented. |
| F-22 Stale artifacts | Done | `web/out` removed; build artifacts ignored. |

Pre-deployment review addendum (2026-12-20): DynamoDB transactional writes in `template.yaml`
were corrected from `dynamodb:TransactWriteItems` to the item-level actions AWS actually
authorizes for transactions (see F-09). The Cognito app client now pins ID/access token validity
to 1 hour explicitly, sign-out clears cached tokens even when revocation fails, and the threat
model/documentation no longer implies the JWT authorizer checks token revocation. Additional
review fixes: the KMS key is retained with the table and user pool; only the Preferences, Draw
and Repair functions require `KMS_KEY_ID` (lazy adapter in the others); local mode fails closed
when Amplify Hosting environment markers are present; the BFF accepts `http://[::1]` as
documented; API access logs no longer interpolate an unescaped error message; DynamoDB
cancellation reasons are mapped to 409 only for conditional/conflict causes; result display
re-checked the envelope version against the current room version after a repair instead of
permanently hiding unchanged givers; and validation rejects all bidi control characters
including U+061C, U+200E and U+200F.

Verification commands run after the pre-deployment review (see final handoff for output): root
`npm test` (60 passed) and `npx tsc --noEmit`, web `npm run lint && npm run typecheck && npm run
build`, `sam validate --lint` and `sam build` (with `node_modules/.bin` on `PATH` so SAM finds the
local `esbuild`), and `npm audit`. No AWS deployment was performed (no credentials available in
this environment).
