<p align="center">
  <img src="docs/assets/sealed-santa-logo.webp" alt="Sealed Santa — circular logo with Santa in an envelope seal" width="180">
</p>

<h1 align="center">Sealed Santa</h1>

<p align="center">
  <em>Even the host can't peek. A Secret Santa where nobody, including the organizer and the host, can see who drew whom.</em>
</p>

<p align="center">
  <a href="https://img.shields.io/badge/Node.js-22-0c0b10?style=flat-square&amp;logo=node.js&amp;logoColor=white"><img alt="Node.js 22" src="https://img.shields.io/badge/Node.js-22-0c0b10?style=flat-square&amp;logo=node.js&amp;logoColor=white"></a>
  <a href="https://img.shields.io/badge/TypeScript-strict-0c0b10?style=flat-square&amp;logo=typescript&amp;logoColor=white"><img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-0c0b10?style=flat-square&amp;logo=typescript&amp;logoColor=white"></a>
  <a href="https://img.shields.io/badge/Next.js-16-0c0b10?style=flat-square&amp;logo=nextdotjs&amp;logoColor=white"><img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-0c0b10?style=flat-square&amp;logo=nextdotjs&amp;logoColor=white"></a>
  <a href="https://img.shields.io/badge/AWS-SAM-e23b27?style=flat-square&amp;logo=amazonwebservices&amp;logoColor=white"><img alt="AWS SAM" src="https://img.shields.io/badge/AWS-SAM-e23b27?style=flat-square&amp;logo=amazonwebservices&amp;logoColor=white"></a>
  <a href="https://img.shields.io/badge/Tests-node%3Atest-0c0b10?style=flat-square"><img alt="Tests with node:test" src="https://img.shields.io/badge/Tests-node%3Atest-0c0b10?style=flat-square"></a>
  <a href="https://img.shields.io/badge/Built%20for-WeMakeDevs%20x%20AWS%20Winter%20Hacks-e23b27?style=flat-square"><img alt="Built for WeMakeDevs x AWS Winter Hacks" src="https://img.shields.io/badge/Built%20for-WeMakeDevs%20x%20AWS%20Winter%20Hacks-e23b27?style=flat-square"></a>
</p>

<p align="center">
  <a href="docs/WRITEUP.md">Writeup</a> ·
  <a href="docs/PROTOCOL.md">Protocol</a> ·
  <a href="docs/THREAT_MODEL.md">Threat model</a> ·
  <a href="docs/DEPLOY.md">Deployment guide</a> ·
  <a href="docs/SECURITY_AUDIT.md">Security audit</a>
</p>

## The problem

Every December a group chat agrees to do Secret Santa. Someone becomes the host, collects wishlists
in a spreadsheet or a chat thread, and runs the draw. In most online Secret Santas that host, or
the site running it, can see every match and every wishlist, which is the one thing participants
assume stays secret. Dropouts make it worse: the usual fix hands the dropout's receiver straight to
their giver, which reveals the dropout's target.

## What Sealed Santa does

Sealed Santa runs the whole exchange in the browser and on AWS:

- the host creates an exchange, sets an optional budget in whole rupees (INR), and shares one invite link;
- each participant joins, writes a wishlist and optional skip list, and chooses a passphrase;
- the host runs the draw once everyone has keys;
- each participant opens exactly one receiver and that receiver's wishlist with their passphrase;
- wishlists, skip lists and the assignment map are stored only as AWS KMS ciphertext;
- each result is sealed to the giver's browser-generated public key, so only that giver's
  passphrase can open it;
- if someone drops out, removing them re-matches a small random pool of givers instead of handing
  the dropout's receiver to the dropout's giver;
- participants can copy the exchange link, bookmark the page, or reopen recent exchanges from a
  device-local list, and the room page refreshes while visible so new joins and repairs appear;
- a signed-in account page shows the caller's account details, current exchanges with their role,
  last unlock, and recent actions (event names, room names and timestamps only; activity expires
  after 90 days);
- accounts confirm by email and can reset a forgotten password with an emailed code; a forgotten
  result passphrase still cannot be recovered.

## Who it is for

Friends, families, roommates, classmates and small remote teams: 2 to 30 people, one link, no app
to install. The host is usually non-technical and plays too, so nothing asks anyone to understand
the cryptography to finish.

## Why it is different

- **The host is a player, not an admin.** The API never returns another member's envelope or
  wrapped key, and the organizer's role has no KMS decrypt permission. The host runs the draw and
  still cannot read anyone else's result through the app.
- **Sealed before storage, not just encrypted at rest.** Each result is encrypted with a random
  AES-256-GCM key, and that key is wrapped with the giver's RSA public key generated in the
  browser. The server only holds ciphertext, public keys and wrapped private keys.
- **Dropout repair that does not leak the dropout's target.** Removing someone re-matches `k - 1`
  other givers (default 3) against the dropout's receiver and their old receivers, widening the
  pool if needed. Only givers whose receiver changed get a new envelope and version bump.
- **A same-origin BFF instead of a public API.** The browser calls the Next.js server on Amplify,
  which forwards an allowlist of routes to API Gateway with the caller's Cognito token. No CORS,
  no API URL in the browser bundle, and request and response size caps in the proxy.
- **Honest about limits.** The draw Lambda sees plaintext in memory for the duration of the
  request, and both the UI and the threat model say so.

## How the seal works

1. **Browser keys.** Each participant generates an RSA-OAEP 2048 keypair in the browser. The
   private key is wrapped with a passphrase (PBKDF2-SHA256, 600,000 iterations, 16-byte salt,
   AES-256-GCM) before upload. The passphrase never leaves the browser and is never stored.
2. **Encrypted preferences.** Wishlists, exclusions and the assignment map are encrypted with AWS
   KMS using `{roomId, memberSub}` as encryption context. DynamoDB stores only ciphertext.
3. **The draw.** The host triggers the draw. A Lambda decrypts preferences in memory, runs the pure
   matching logic (no self-gifts, no excluded pairs, avoiding mutual swaps when possible), and
   writes one envelope per giver: a random AES-256-GCM key encrypts
   `{receiverName, wishlist, budget, version}`, then that key is wrapped with the giver's RSA public
   key. Plaintext is never persisted or logged.
4. **Opening a result.** A giver fetches only their own envelope and wrapped private key and
   decrypts in the browser. The unwrapped key is non-extractable and lives in memory only.
5. **Dropout repair.** Removing someone after the draw re-matches a small random pool of givers
   against the dropout's receiver and their old receivers, widening the pool if needed up to a full
   redraw. Only givers whose receiver changed get a new envelope and bumped version.

> **Honest limits:** the draw and repair Lambdas see plaintext in memory during execution; AWS
> account operators are trusted; a forgotten passphrase means a lost result; dropout repair privacy
> is probabilistic, not absolute. See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) for the full model.

## Architecture

```text
Browser (WebCrypto) -- same-origin /api/* --> Next.js BFF on Amplify Hosting
                                                        |
                                                        v
                         API Gateway HTTP API (Cognito JWT authorizer)
                                                        |
                                                        v
                                      Lambda (nodejs22.x, 7 functions)
                                                        |
                                              +---------+---------+
                                              v                   v
                                      DynamoDB (single table)   AWS KMS
```

| Path | Role |
| --- | --- |
| `core/` | Pure draw and repair logic. No I/O, shared by backend and tests. |
| `crypto/` | WebCrypto helpers: key wrapping, envelope seal/open, validators. Shared by backend, web and tests. |
| `backend/` | Lambda handlers, DynamoDB and in-memory repositories, real and fake KMS adapters, entry points in `backend/functions/`. |
| `web/` | Next.js App Router + Tailwind CSS app, TypeScript, same-origin BFF proxy under `app/api/[...path]/`. Cookie-free Cognito auth (email/password, confirmation, password reset) with `amazon-cognito-identity-js`; no Amplify client library. |
| `template.yaml` | AWS SAM stack: Cognito, HTTP API, seven least-privilege Lambdas, DynamoDB table, one KMS key, alarms. |
| `docs/` | Protocol, threat model, deployment guide, writeup and design notes. |
| `scripts/` | Operational helpers such as `inspect-table.ts`. |

All AWS resources deploy to `ap-south-1`. AWS SDK v3 only; no ORM, CDK, Serverless Framework or
Amplify Gen 2. Tests use `node:test` through `tsx`, with no test framework.

## AWS services

| Service | Use |
| --- | --- |
| AWS Amplify Hosting | Hosts the Next.js server app (`WEB_COMPUTE`) via `amplify.yml`, including the same-origin BFF route handler. |
| Amazon Cognito | Email/password auth with confirmation and forgot-password reset codes, 1-hour ID/access tokens, 7-day refresh tokens, and refresh-token revocation on sign-out. API Gateway verifies every request with the user pool JWT authorizer. |
| Amazon API Gateway | HTTP API with the ten authenticated routes, throttling, access logs and Cognito authorizer. The browser only reaches it through the BFF. |
| AWS Lambda | Seven Node.js 22 functions: rooms, keys, preferences, draw, repair, result and account. Each has its own least-privilege IAM role. |
| Amazon DynamoDB | Single table with PITR, retain policies, conditional writes and transactions for rooms, wrapped keys, ciphertexts and envelopes; account activity expires after 90 days via TTL. |
| AWS KMS | One symmetric key encrypts preferences and assignments; only Draw and Repair roles can decrypt. |
| CloudWatch and SNS | Alarms for draw/repair failures, throttles, timeouts and API 4xx/5xx rates, with optional `AlertEmail`. |

## Run locally

Requires Node.js 22 and npm. Run `npm ci` on the platform you are using so the native esbuild
binary matches it.

```bash
npm ci
npm test
npm run typecheck
```

### Web app without AWS

```bash
cd web
npm ci
cp .env.example .env.local          # PowerShell: Copy-Item .env.example .env.local
# change NEXT_PUBLIC_SEALED_SANTA_LOCAL=false to true in web/.env.local
npm run dev
```

Local mode runs the full flow without AWS credentials: accounts use a local auth endpoint
(including an on-screen reset code for the forgot-password flow) and the real backend handlers
with the in-memory repository and fake KMS, plus the real browser-side WebCrypto code. Data lives
in the dev server process and resets on restart. Never enable `NEXT_PUBLIC_SEALED_SANTA_LOCAL` on
a deployed site; the app fails closed during an Amplify Hosting build if it is set.

### AWS mode

Leave local mode unset/false and set `SEALED_SANTA_API_URL`, `NEXT_PUBLIC_USER_POOL_ID` and
`NEXT_PUBLIC_CLIENT_ID` in `web/.env.local` from the backend stack outputs. The browser calls the
same-origin `/api/...` BFF, which forwards to API Gateway with the caller's Cognito token; API
Gateway needs no CORS.

## Tests and verification

```bash
npm ci && npm test && npm run typecheck
cd web && npm ci && npm run lint && npm run typecheck && npm run build
```

`npm test` runs 86 tests with `node:test` through `tsx`: draw and repair permutations in `core/`,
WebCrypto key wrapping and the envelope format in `crypto/`, the full backend flow against an
in-memory repository and fake KMS in `backend/app.test.ts` (including account rooms, activity and
last unlock), the DynamoDB error mapping and lazy runtime KMS setup in `backend/`, and in
`web/lib/` the BFF allowlist, size caps, local mode and password reset, error code coverage, room
links, preference payloads, stale-result handling, account response validation and device-local
exchange history.

## Deploy

See [docs/DEPLOY.md](docs/DEPLOY.md) for the full SAM backend deployment, Amplify Hosting setup,
Cognito demo users, verifying that DynamoDB contains only ciphertext, and teardown.

## AI tools used

- **OpenCode** (DeepSeek V4.1 Flash) as the coding assistant for implementation, tests and
  documentation. Every diff was reviewed, run and committed by the maintainer.
- **Google Gemini** image generation for the circular Santa seal and logo artwork supplied by the
  maintainer, cropped and exported as circular assets for the web app and this README.

## Licence

Code in this repository is released under the MIT License. See [LICENSE](LICENSE).

## Credits and third-party assets

- **Santa seal and logo artwork** (`web/public/sealed-santa-logo.webp`,
  `docs/assets/sealed-santa-logo.webp`, `web/public/santa-seal.webp`, `web/app/icon.png`): derived
  from Gemini-generated images supplied by the maintainer, cropped and exported by the maintainer.
  No official Santa, AWS or WeMakeDevs marks are used.
- **Fonts**: Bricolage Grotesque, Instrument Serif and Geist Mono via `next/font/google`,
  self-hosted at build time under the SIL Open Font License 1.1.
- **Dependencies**: Next.js, React, Tailwind CSS, `tsx` and esbuild (MIT); `amazon-cognito-identity-js`
  and the AWS SDK v3 (Apache-2.0); TypeScript (Apache-2.0). Versions are pinned in the lockfiles.

## What is next

- HttpOnly session cookies at the BFF instead of Cognito tokens in `localStorage`.
- Nonce-based CSP without `'unsafe-inline'`.
- A signed, append-only room transcript so a client can detect rollback to an older envelope.
- A larger-room matching review and an analysis of repair sampling uniformity.
- SES for Cognito confirmation emails instead of the default sender.
