# Sealed Santa
Secret Santa where nobody, including the organizer and the host, can see who drew whom.
Built for WeMakeDevs x AWS Winter Hacks.

## Stack (do not add to it without asking)
- TypeScript everywhere, strict mode. Node.js 22, ES modules. Tests: node:test through tsx,
  no test framework.
- Frontend: Next.js (App Router) + Tailwind CSS, TypeScript, deployed as a Next.js server on
  Amplify Hosting. Same-origin Route Handler BFF proxy under `/api/`: the browser never calls API
  Gateway directly. Auth with amazon-cognito-identity-js, no Amplify client library.
- Backend: AWS SAM (template.yaml), TypeScript bundled by SAM esbuild. HTTP API with Cognito
  JWT authorizer, Lambda (nodejs22.x), DynamoDB single table, one KMS symmetric key. AWS SDK
  v3 only. Region ap-south-1.
- Do not use Amplify Gen 2, CDK, Serverless Framework or any ORM. Do not add wasm unless a
  measured heavy task justifies it; WebCrypto covers the crypto.
- core/ and crypto/ are shared by backend and web. Never duplicate them.

## Layout
core/       pure logic (draw, repair), no I/O, TypeScript, unit tested
crypto/     WebCrypto helpers (browser + Node tests), envelope format, TypeScript
backend/    Lambda handlers, repository (DynamoDB + in-memory), KMS adapter (real + fake),
            Lambda entry points in backend/functions/, TypeScript
web/        Next.js + Tailwind app, TypeScript
docs/       PROTOCOL.md, THREAT_MODEL.md, DEPLOY.md
scripts/    small helper scripts, TypeScript
template.yaml

## Security protocol (source of truth)
1. Keys: browser generates an RSA-OAEP 2048 / SHA-256 keypair per user. The private key is wrapped
   in the browser (PBKDF2-SHA256, 600000 iterations, 16-byte salt, AES-256-GCM). The server stores
   only the public key (JWK) and the wrapped private key. The passphrase never leaves the browser.
2. Preferences (wishlist, exclusions) go over TLS to a Lambda, which encrypts them immediately with
   KMS (EncryptionContext: roomId, memberSub) and stores only the ciphertext.
3. Draw (organizer only): Lambda decrypts preferences, runs core draw (valid permutation: no
   self-gifts, no excluded pairs, avoid mutual swaps when possible). It stores the assignment map
   KMS-encrypted, and for each giver stores an envelope: a random AES-256-GCM key encrypts
   {receiverName, wishlist, budget, version}; that key is wrapped with the giver's RSA public key.
   Plaintext is never persisted or logged.
4. Result: giver fetches their envelope and wrapped private key, decrypts in the browser.
   The unwrapped key is non-extractable and kept in memory only.
5. Dropout repair (organizer only): let P be the dropout's giver and S the dropout's receiver.
   Pick k-1 other givers at random (default k=3). Re-match those k givers against {S} plus their
   old receivers. Widen k if no valid matching exists, up to a full re-draw. Bump version only
   for givers whose receiver changed. Never just give P the receiver S: that reveals the
   dropout's target to P.
6. Honest limits: the Lambda sees plaintext in memory during draw/repair. The KMS key policy
   allows Decrypt only to the Lambda execution roles. A forgotten passphrase means a lost result.

## Working rules
- Never run git commit or git push. I commit after reviewing.
- One task per prompt. When done, list files changed and how to test them.
- Write tests for core logic, run them, and show the output.
- No dead code, no commented-out code, no TODOs that pretend to work, no fake data in real paths.
- Comments explain why, not what. No banner comments, no emoji.
- Small functions, descriptive names, explicit error handling, no empty catch blocks.
- Minimal dependencies. Justify any new one in one line.
- Never log request bodies, plaintext, keys or tokens. Log event names and ids only.
- Validate all input at the handler boundary (types, lengths, limits).
- If unsure about an AWS property or API, say so. Do not invent resource properties.
- Match existing style. Do not reformat unrelated files.
- Detailed formats and limits live in docs/PROTOCOL.md and docs/THREAT_MODEL.md. Keep them in sync.
