# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are organizers and participants of casual gift exchanges: friends, families, roommates, classmates and small remote teams (2-30 people). Most participants are non-technical and arrive from a shared invite link on a phone or laptop. They want to join quickly, say what they like, and find out who they are buying for without the organizer or anyone else peeking.

Secondary audience: hackathon judges evaluating privacy claims, code quality and AWS usage.

## Product Purpose

Sealed Santa runs a Secret Santa draw in which nobody, including the organizer and the host, can read who drew whom through the app. Each participant gets one receiver and that receiver's wishlist, sealed so only that participant's passphrase can open it. Success means an organizer can create a room, share a link, collect wishlists and run the draw in a couple of minutes, and every participant can open their own result on any device without needing an account setup manual.

## Positioning

Unlike paper draws or organizer-visible Secret Santa apps, the assignment is sealed to each giver's browser-generated RSA key before it leaves the draw service, and the organizer has no admin view of results. A drop-out can be repaired without simply handing the dropout's giver the dropout's receiver. This is achieved with KMS-encrypted storage, per-giver envelopes and a Next.js BFF proxy in front of the AWS API.

## Operating Context

- Web app hosted on AWS Amplify Hosting (Next.js server), talking same-origin to a Next.js Route Handler BFF that forwards to an AWS HTTP API in `ap-south-1`.
- Auth: Cognito email/password via `amazon-cognito-identity-js` with email confirmation and
  forgot-password reset; no Amplify client library. Resetting an account password does not recover
  a result passphrase.
- Storage: DynamoDB single table; KMS symmetric key encrypts preferences and the assignment map.
- Used alongside a share link (`/room?id=<roomId>`), which participants paste into the browser.
- Honest limits that must stay visible somewhere appropriate, not hidden: the draw and repair Lambdas see plaintext in memory during execution; the AWS account operator is trusted; a forgotten passphrase cannot be recovered; dropout repair privacy is probabilistic.

## Capabilities and Constraints

- Room creation with room name, optional budget in whole rupees (INR only; 0 or blank means unset) and organizer display name; organizer auto-joins.
- Join by share link or 22-character room id while the room is open; max 30 members.
- Device-local recent exchange list (room metadata only), copyable exchange links, a manual refresh
  control plus 12-second visible polling, and an explicit replace guard for a saved wishlist and
  skip list.
- Signed-in account page: email and account ID, last unlock time and room, current exchanges with
  role (Host or Member), status, member count, budget when set, and recent activity (event names,
  room names and timestamps only; latest 20 events from the past 90 days).
- Account auth: email confirmation with resend, sign-in, password reset with an emailed code,
  token refresh and sign-out revocation. Local mode exposes a dev-only reset code on screen and
  invalidates older local sessions after a reset.
- Per-user RSA-OAEP 2048 keypair generated in the browser; private key wrapped with PBKDF2-SHA256 (600000 iterations) + AES-256-GCM using a user passphrase that never leaves the browser.
- Wishlist (<=500 code points, <=2000 UTF-8 bytes) and optional exclusions (mutual, <=29); encrypted with KMS before storage and never returned by the API.
- Organizer draw: valid permutation, no self-gifts, no excluded pairs, avoids mutual swaps when possible.
- Sealed envelopes per giver; result opens in the browser only.
- Dropout repair after draw: small random pool (default k=3, widened if needed), bumps assignment version only for givers whose receiver changed, removes the dropped member's data.
- Next.js Route Handler BFF under `/api/`: allowlisted routes/methods, required Cognito bearer token, request/response size caps, timeout, no-store, no CORS on API Gateway.
- Without configuration, the app shows an honest "not connected" state. `NEXT_PUBLIC_SEALED_SANTA_LOCAL=true` enables a development-only local adapter and must never be set in a deployed build.
- No real users, testimonials, press or customer logos exist yet; none should be fabricated.

## Brand Commitments

- Name: Sealed Santa.
- Voice: warm, plain-spoken, confident, concise. Avoid technical jargon, fear-based security copy and absolute claims such as "nobody can ever see".
- No emoji in UI or code.
- Keep the festive/secret-gift spirit without childish clip art or generic dark-purple AI-template styling.

## Evidence on Hand

- Working code and tests in `core/`, `crypto/`, `backend/`, `web/`, `template.yaml`.
- `docs/PROTOCOL.md` and `docs/THREAT_MODEL.md` contain the authoritative security behavior.
- No user research, analytics, testimonials or performance benchmarks yet.

## Product Principles

1. Show the product before the plumbing: users should see what Sealed Santa does, not environment variables or architecture.
2. Ask for the least attention needed: short copy, one clear primary action per state, technical depth behind a disclosure.
3. Stay truthful about privacy: use confident plain language, never overclaim, keep the honest limits reachable.
4. Make the draw feel like a small ritual: polished, warm, festive and calm, not dense or corporate.
5. Never make a non-technical participant read documentation to finish the flow.

## Accessibility & Inclusion

- Semantic HTML, persistent visible labels, fieldset/legend for groups, `aria-live` status and errors.
- Full keyboard operation with visible focus rings; skip link on every page.
- Body text contrast >= 4.5:1, large text >= 3:1.
- Responsive from 360px phones to wide desktops; reduced-motion support for any animation.
