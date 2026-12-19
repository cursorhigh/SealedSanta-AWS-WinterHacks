# Sealed Santa

Secret Santa where nobody, including the organizer and the host, can see who drew whom.

Built for WeMakeDevs x AWS Winter Hacks.

## Problem

Organizers of online Secret Santas usually see the full assignment, and participants often send
wishlists and exclusion lists to a server or spreadsheet in plaintext. Sealed Santa keeps the
draw sealed: the server stores only ciphertext and sealed envelopes, each participant opens only
their own envelope in the browser, and even the organizer cannot read anyone's result through
the app.

## How it works

1. Each participant generates an RSA-OAEP 2048 keypair in the browser. The private key is wrapped
   with a passphrase (PBKDF2-SHA256, 600000 iterations, AES-256-GCM) before it is sent to the
   server. The passphrase never leaves the browser and is never stored.
2. Wishlists and exclusions go over TLS to the Next.js BFF proxy and on to the Lambda, which
   encrypts them immediately with AWS KMS using `{roomId, memberSub}` as the encryption context.
   Only ciphertext is stored.
3. The organizer triggers the draw. A Lambda decrypts preferences in memory, runs the pure draw
   logic (no self-gifts, no excluded pairs, avoiding mutual swaps when possible), stores the
   assignment map encrypted with KMS, and writes one sealed envelope per giver: a random
   AES-256-GCM key encrypts `{receiverName, wishlist, budget, version}` and that key is wrapped
   with the giver's RSA public key.
4. Each giver fetches their own envelope and wrapped private key and decrypts in the browser
   with their passphrase. The private key is non-extractable and kept in memory only; after
   key setup the browser discards the generated extractable key. Passphrases must be at least 12
   characters.
5. If someone drops out after the draw, the organizer removes them. A fresh pool of givers
   (at least 3) is re-matched against the dropout's receiver and their old receivers, widening
   the pool if needed. Only givers whose receiver changed get a new envelope and bumped version.
6. Honest limits: the draw and repair Lambdas see plaintext in memory during execution, the AWS
   account operator is trusted, a forgotten passphrase means a lost result, and repair privacy
   is probabilistic rather than absolute. See `docs/THREAT_MODEL.md`.

## Architecture

- `core/` - pure draw and repair logic, TypeScript, no I/O, shared by backend and tests.
- `crypto/` - WebCrypto helpers (base64, key wrapping, envelope seal/open, validators), shared
  by backend, web app and tests.
- `backend/` - Lambda handlers, in-memory and DynamoDB repositories, fake and AWS KMS adapters,
  Lambda entry points in `backend/functions/`.
- `web/` - Next.js (App Router) + Tailwind CSS server app, TypeScript, deployed on Amplify
  Hosting. Auth with `amazon-cognito-identity-js`. A same-origin Route Handler BFF proxy
  (`web/app/api/[...path]/route.ts`) forwards allowlisted API calls with the caller's Cognito
  token, so the browser never calls API Gateway directly and the API needs no CORS.
- `template.yaml` - AWS SAM stack: Cognito user pool and client with token revocation and
  deletion protection, HTTP API with Cognito JWT authorizer, throttling, access logs and alarms,
  six least-privilege Lambdas with reserved concurrency, one DynamoDB table with PITR and Retain
  policies, one KMS key with encryption-context policy conditions.
- `docs/` - `PROTOCOL.md`, `THREAT_MODEL.md`, `DEPLOY.md`.
- `scripts/` - helper scripts such as `inspect-table.ts`.

All AWS resources are in `ap-south-1`. Lambda runtime is `nodejs22.x`; tests use `node:test`
through `tsx` (no test framework). AWS SDK v3 only.

## AWS services used

The deployed app uses AWS for every part of the running system; local mode is only for
development without AWS credentials.

| Service | How Sealed Santa uses it |
| --- | --- |
| AWS Amplify Hosting | Hosts the Next.js server app (`WEB_COMPUTE`) through `amplify.yml`, including the same-origin `/api/[...path]` BFF route handler. Amplify is used for hosting only; auth uses Cognito directly. |
| Amazon Cognito | `UserPool` and `UserPoolClient` in `template.yaml` handle email/password auth, email confirmation and token revocation. `web/lib/auth.ts` signs up, confirms and signs in with `amazon-cognito-identity-js`; the HTTP API verifies every request with its Cognito JWT authorizer. |
| AWS Lambda | Six Node.js 22 functions in `backend/functions/` (rooms, keys, preferences, draw, repair, result) run the handlers in `backend/handlers/`. Each has its own IAM role and reserved concurrency cap. |
| Amazon DynamoDB | The single `Table` in `template.yaml` stores rooms, members, wrapped keys, KMS ciphertexts, assignments and sealed envelopes. `backend/repository/dynamodb.ts` uses `DynamoDBDocumentClient` with consistent reads, condition checks and transactional writes. |
| Amazon API Gateway | The HTTP API exposes the eight authenticated routes with throttling, privacy-preserving access logs and a Cognito authorizer. The browser only reaches it through the Amplify-hosted BFF. |
| AWS KMS | One symmetric key encrypts preferences, exclusions and the assignment map with `{roomId, memberSub}` encryption context; Draw and Repair are the only roles allowed to decrypt. |
| CloudWatch and SNS | Alarms cover draw/repair errors, throttles and timeouts plus API 4xx/5xx rates, with an optional `AlertEmail` subscription. |

## Threat model

Summarised from `docs/THREAT_MODEL.md`:

- The server (Lambda + KMS) sees preference plaintext and the assignment during draw and repair.
  It never persists or logs plaintext, and KMS ciphertexts are bound to room and member context.
- The organizer can create rooms, draw and remove members, but the API never returns another
  member's envelope or wrapped key, so the organizer cannot read results through the app.
- Amplify Hosting runs the reviewed Next.js app. Its BFF proxy sees the Cognito ID token and
  API request/response payloads (preference plaintext on upload, ciphertexts and envelopes on
  read) in server memory, but never the passphrase or the unwrapped private key. A compromised
  host or modified client is equivalent to client compromise.
- The AWS account root / cloud operator is trusted operationally. Rollback protection is not
  provided by the app.
- Passphrases can be brute-forced offline if the wrapped private key is exfiltrated; use a
  strong passphrase. There is no passphrase recovery.
- Dropout repair only changes a small pool, so the dropout's giver can infer their new receiver
  is among the pool with some probability. Widening the pool improves privacy at the cost of
  more changes.

## Run locally

Prerequisites: Node.js 22 and npm.

```bash
npm install
npm test
npm run typecheck
```

Tests cover `core/`, `crypto/` and the full backend application flow with an in-memory repository
and fake KMS.

For the web app without AWS, enable local mode:

```bash
cd web
npm install
cp .env.example .env.local
# set NEXT_PUBLIC_SEALED_SANTA_LOCAL=true in web/.env.local
npm run dev
```

Local mode runs the full flow locally: accounts use a local auth endpoint, and the same-origin
`/api/...` BFF route dispatches to the real backend handlers backed by the in-memory repository
and fake KMS, with the real browser-side WebCrypto code. Data lives only in the dev server
process and resets when it restarts; accounts are confirmed automatically. Never set
`NEXT_PUBLIC_SEALED_SANTA_LOCAL` on a deployed site.

For AWS mode, leave local mode unset and set the server-only `SEALED_SANTA_API_URL` (the stack
output `ApiUrl`) plus `NEXT_PUBLIC_USER_POOL_ID` and `NEXT_PUBLIC_CLIENT_ID` in `web/.env.local`
from the backend stack outputs. The browser calls the same-origin `/api/...` BFF route, which
forwards to the API with the signed-in user's Cognito token. With no values the app still builds
but API and auth calls fail with a clear message. See `docs/DEPLOY.md`.

## Deploy

See `docs/DEPLOY.md` for the full walkthrough: SAM backend deployment, Amplify Hosting setup,
Cognito demo users, verifying that the DynamoDB table contains only ciphertext, and teardown.

## AI assistance

Built with OpenCode (DeepSeek model) as the coding assistant; every diff was read, tested, and committed by me.

## Limits

- The draw and repair Lambdas see plaintext in memory for the duration of the request.
- KMS ciphertexts can be decrypted by the Draw and Repair Lambda roles by design.
- A forgotten passphrase cannot be recovered, and the organizer cannot reset it.
- No guarantee against a malicious cloud operator with full account access.
- Room membership is capped at 30 members.
