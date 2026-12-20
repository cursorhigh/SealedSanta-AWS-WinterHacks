# Sealed Santa: a Secret Santa where even the host can't peek

<p align="center">
  <img src="assets/sealed-santa-logo.webp" alt="Sealed Santa — circular logo with Santa in an envelope seal" width="160">
</p>

## The problem

Every December a group chat agrees to do Secret Santa. Someone becomes the host, collects
wishlists in a spreadsheet or chat thread, and runs the draw. In most online Secret Santas that
host, or the site running it, can see every match and every wishlist, which is the one thing
participants assume stays secret. Dropouts make it worse: the usual fix hands the dropout's
receiver straight to their giver, which reveals the dropout's target.

## What Sealed Santa does

Sealed Santa runs a whole exchange for 2 to 30 people:

- the host creates an exchange with an optional budget in whole rupees (INR) and shares one invite link;
- each participant joins, writes a wishlist and optional skip list, and chooses a passphrase;
- the host runs the draw once everyone has keys;
- each participant opens exactly one receiver and that receiver's wishlist with their passphrase;
- a signed-in account page lists current exchanges with role, last unlock and recent actions
  (event names and timestamps only; activity expires after 90 days);
- accounts confirm by email and can reset a forgotten password with an emailed code (the result
  passphrase itself still cannot be recovered);
- wishlists, skip lists and the assignment map are encrypted with AWS KMS and stored only as
  ciphertext;
- each result is sealed to the giver's browser-generated public key, so only that giver's
  passphrase can open it;
- if someone drops out, removing them re-matches a small random pool of givers instead of handing
  the dropout's receiver to the dropout's giver.

The host plays too. The API never returns another member's envelope or wrapped key, and the
organizer's role has no KMS decrypt permission, so the host can run the draw without reading
anyone else's result through the app.

## How it works

Each participant's browser generates an RSA-OAEP 2048 keypair. The private key is wrapped with the
participant's passphrase using PBKDF2-SHA256 (600,000 iterations, 16-byte salt) and AES-256-GCM
before upload. The passphrase never leaves the browser.

On draw, a Lambda decrypts preferences in memory, runs the pure matching logic (no self-gifts, no
excluded pairs, avoiding mutual swaps when possible), and seals one envelope per giver: a random
AES-256-GCM key encrypts `{receiverName, wishlist, budget, version}`, then that key is wrapped with
the giver's RSA public key. A giver fetches only their own envelope and wrapped private key and
decrypts in the browser; the unwrapped key is non-extractable and lives in memory only.

## The hard part: dropout repair

After the draw, if someone drops out, the obvious repair hands the dropout's receiver to the
dropout's giver. That leaks the dropout's target to their giver.

Instead, let `P` be the dropout's giver and `S` the dropout's receiver. Sealed Santa picks `k - 1`
other givers at random (default `k = 3`) and re-matches those `k` givers against `{S}` plus their
old receivers. The search respects no-self-gift and skip-list constraints, widens the pool if no
valid matching exists, and falls back to a full redraw if necessary. Only givers whose receiver
changed get a new sealed envelope and a bumped version.

## Where AWS fits

The backend is one AWS SAM stack (`template.yaml`) targeting `ap-south-1`:

| AWS service | Role |
| --- | --- |
| AWS Amplify Hosting | Hosts the Next.js server app (`WEB_COMPUTE`), including the same-origin `/api` BFF Route Handler. The BFF forwards an allowlist of routes with the caller's Cognito token, so API Gateway needs no CORS and the API URL never reaches the browser. |
| Amazon Cognito | Sign-up, email confirmation, sign-in, forgot-password reset codes, 1-hour ID/access tokens, 7-day refresh tokens and refresh-token revocation on sign-out. API Gateway verifies every request with the user pool JWT authorizer. |
| Amazon API Gateway | HTTP API with ten authenticated routes, throttling, privacy-preserving access logs and a Cognito JWT authorizer. |
| AWS Lambda | Seven Node.js 22 functions: rooms, keys, preferences, draw, repair, result and account. Each has its own least-privilege IAM role. |
| Amazon DynamoDB | One table stores rooms, members, public keys, wrapped private keys, KMS ciphertexts, sealed envelopes and per-user account records (room membership index, activity, last unlock), with point-in-time recovery, conditional writes, transactions and 90-day TTL on activity. |
| AWS KMS | One symmetric key encrypts preferences and assignments with `{roomId, memberSub}` encryption context; only the Draw and Repair roles can decrypt, and the key policy requires those context keys. |
| CloudWatch and SNS | Alarms cover draw/repair errors, throttles, timeouts and API 4xx/5xx rates, with an optional email subscription. |

The draw Lambda is the only place plaintext is seen on the server, and only in memory during the
request. Nothing readable is persisted or logged. The protocol, threat model and deployment
guide are in `docs/`.

## Honest limits

The draw and repair Lambdas see plaintext in memory during execution; AWS account operators are
trusted; a forgotten passphrase means a lost result; dropout repair privacy is probabilistic, not
absolute. See [THREAT_MODEL.md](THREAT_MODEL.md) for the full model.

## Verification

Eighty-six tests cover the draw and repair logic in `core/`, the WebCrypto key wrapping and
envelope format in `crypto/`, the full backend flow against an in-memory repository and fake KMS
(including account rooms, activity and last unlock), the DynamoDB error mapping and lazy runtime
KMS setup, and the web-side BFF allowlist, size caps, local mode and password reset, error code
coverage, room links, preference payloads, stale-result handling, account response validation and
device-local exchange history. The web app passes ESLint, strict TypeScript checks and a
production build. The SAM template passes `sam validate --lint` and builds all seven function
bundles with `sam build` when the repo's esbuild is on `PATH`. The two-phase security audit in
[SECURITY_AUDIT.md](SECURITY_AUDIT.md) records five medium findings, all fixed, plus the
defense-in-depth hardening that shipped with them.

Sealed Santa was built for WeMakeDevs x AWS Winter Hacks in December 2026, with tests and the
audit written alongside the code. There is no AI or LLM in the runtime path; the draw is
deterministic and testable.

## AI tools used

- **OpenCode** (DeepSeek V4.1 Flash) as the coding assistant for implementation, tests and
  documentation. Every change was reviewed, run and committed by the maintainer.
- **Google Gemini** image generation for the Santa seal and logo artwork supplied by the
  maintainer; the images were cropped to circular assets and exported for the web app.

## Credits and licences

Code in this repository is released under the [MIT License](../LICENSE). Fonts (Bricolage
Grotesque, Instrument Serif and Geist Mono) are loaded through `next/font/google` under the SIL
Open Font License 1.1. Next.js, React, Tailwind CSS, `tsx` and esbuild are MIT; TypeScript,
`amazon-cognito-identity-js` and the AWS SDK v3 are Apache-2.0.

The circular Santa seal and logo artwork in `web/public/`, `web/app/icon.png` and
`docs/assets/sealed-santa-logo.webp` were derived from Gemini-generated images supplied by the
maintainer and cropped/exported for this project. No official Santa, AWS or WeMakeDevs marks are
used.

## Links

- Repository: <https://github.com/cursorhigh/SealedSanta-AWS-WinterHacks>
- Protocol: [PROTOCOL.md](PROTOCOL.md)
- Threat model: [THREAT_MODEL.md](THREAT_MODEL.md)
- Deployment guide: [DEPLOY.md](DEPLOY.md)
