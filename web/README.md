# Sealed Santa web app

Next.js (App Router) server app for Sealed Santa, hosted on Amplify Hosting. The browser talks
only to this app: Cognito authentication, keypair generation, passphrase wrapping and opening the
result envelope happen in the browser, and all AWS API calls go through a same-origin Route
Handler (`app/api/[...path]/route.ts`) that forwards the caller's Cognito token to the AWS HTTP
API. The shared crypto code is imported directly from `../crypto/` and is never duplicated here.

## Requirements

- Node.js 22
- npm

## Configuration

Copy `.env.example` to `.env.local` and fill in the values from the deployed stack outputs:

| Variable | Scope | Value |
| --- | --- | --- |
| `SEALED_SANTA_API_URL` | Server only | HTTP API base URL, e.g. `https://<api-id>.execute-api.ap-south-1.amazonaws.com` (no stage path, no trailing slash). Read at runtime by the BFF route handler |
| `NEXT_PUBLIC_USER_POOL_ID` | Browser, build time | Cognito user pool id, e.g. `ap-south-1_AbCdEfGhI` |
| `NEXT_PUBLIC_CLIENT_ID` | Browser, build time | Cognito app client id (public client without a secret) |
| `NEXT_PUBLIC_SEALED_SANTA_LOCAL` | Browser and server, build time | Set to `true` for local-only mode with in-memory storage, fake KMS and local accounts. Leave unset/false for AWS and never enable it on a deployed site |

`NEXT_PUBLIC_*` values are inlined into the browser bundle at build time, so rebuild after
changing them. `SEALED_SANTA_API_URL` is never inlined and never sent to the browser. The build
succeeds without an `.env` file; sign-in and API calls then report that the app is not
configured.

### Local mode

With `NEXT_PUBLIC_SEALED_SANTA_LOCAL=true`, the home CTAs, auth form and room flows all work
without AWS:

- `app/api/local-auth/[action]/route.ts` handles sign-up, sign-in, forgot-password and
  reset-password with scrypt password hashes and HMAC-signed session tokens (24-hour expiry,
  invalidated by a password reset); accounts are confirmed immediately because there is no email
  sender, and the local reset code is returned in the response for display on screen.
- `app/api/[...path]/route.ts` runs the same route/method allowlist, auth check, body caps and
  response headers, then dispatches to the real backend handlers (`backend/app.ts`) using the
  in-memory repository (`backend/repository/memory.ts`) and fake KMS
  (`backend/kms/fake.ts`) in one shared server-side store (`lib/local/store.ts`). This includes
  the account endpoints (`GET /api/me/account` and `POST /api/rooms/{id}/me/unlock`).
- Browser-side key generation, passphrase wrapping, envelope sealing/opening and validation use
  the real `crypto/` modules.
- All local data (accounts, rooms, ciphertexts, keys, envelopes) lives in memory in the web
  server process and resets on restart. Local session tokens are kept in `localStorage` under
  `sealed-santa:local-session`; they are not Cognito tokens and are only accepted while local
  mode is enabled.
- Both local and AWS modes keep a small device-local exchange list in `localStorage` under
  `sealed-santa:exchanges:<sub>` (room id, name, status and last-opened time) so the signed-in home
  page can offer a way back to recent exchanges. It is pruned on 403/404 and never stores wishlists,
  matches, passphrases or keys.

Local mode is for development and manual testing only. Do not set
`NEXT_PUBLIC_SEALED_SANTA_LOCAL` in Amplify or any deployed environment; the app fails closed
during an Amplify Hosting build (when `AWS_APP_ID` or `AWS_BRANCH` is present) instead of
deploying local auth.

## Scripts

```bash
npm run dev        # local development on http://localhost:3000
npm run build      # production server build in .next/
npm run start      # serve the production build on http://localhost:3000
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
```

Use `npm run build && npm run start` to check the production build locally; the BFF route only
exists on the Next.js server.

## BFF proxy notes

- `app/api/[...path]/route.ts` runs on the Node.js runtime and is always dynamic (`no-store`).
- Only exact allowlisted backend routes and methods are forwarded; everything else gets a local
  404 without an upstream call. The allowlist covers the ten routes in `docs/PROTOCOL.md`
  section 4, including `GET /me/account` and `POST /rooms/{id}/me/unlock`. The upstream URL is
  built from validated, URL-encoded room ids and member subs.
- The caller's `Authorization: Bearer <Cognito ID token>` is required (401 otherwise) and is the
  only incoming header forwarded, together with `Content-Type: application/json` for bodies.
- Request bodies are capped at 32 KB (413) and upstream responses at 256 KB (502). Upstream
  fetches use a 40-second timeout and fail with 502 `upstream_unavailable` when unreachable.
- `SEALED_SANTA_API_URL` must be an `https://` origin with no path, query or credentials (plain
  `http://` is accepted only for `localhost`/`127.0.0.1` local development). Missing or invalid
  values return 503 `config_error`.
- Upstream responses must be valid JSON (or JSON-error free); non-JSON, invalid JSON and
  oversized responses return 502 `bad_upstream_response`.
- Responses carry `cache-control: no-store`, `x-content-type-options: nosniff`,
  `referrer-policy: no-referrer` and a restrictive `default-src 'none'` CSP. App pages add CSP,
  HSTS, Referrer-Policy, X-Content-Type-Options, X-Frame-Options and Permissions-Policy in
  `next.config.ts`. The proxy adds no CORS headers; the API Gateway has no CORS configuration
  because browsers no longer call it.
- Never log request bodies, tokens, keys or plaintext.

## Layout

- `app/api/` - same-origin BFF Route Handler (`[...path]/route.ts`) and local-only auth route
  (`local-auth/[action]/route.ts`)
- `app/` - layout, home page, room page, account page, global Tailwind/CSS variables, icon
- `lib/` - `env.ts` (public build-time Cognito config), `auth.ts` (Cognito wrapper with password
  reset), `api.ts` (typed same-origin fetch with bearer token), `room-types.ts` (API types, limits, client
  validation), `account-types.ts` (account response validation and labels), `errors.ts` (error-code
  copy), `room-link.ts`, `preferences.ts`, `result-state.ts`, `exchange-history.ts`,
  `use-browser-origin.ts`, `ui.ts`, and `local/` (server-only local mode adapter: in-memory
  backend store, local auth tokens/passwords and route dispatch). The visual system is the
  editorial paper-and-ink system implemented in `app/globals.css` and `lib/ui.ts`.
- `components/` - auth provider/panel, home forms, recent-exchanges card, room header/link copy,
  invite slip, member list, key setup, preferences, organizer panel, result panel, account client,
  server visibility panel. The room page polls `GET /api/rooms/{id}` every 12 seconds while
  visible, refreshes on focus/visibility changes, and offers a manual Refresh control; the
  saved-wishlist card stays collapsed behind an explicit replace action so a reload cannot
  overwrite it with a blank form. After a successful unlock the result panel posts
  `POST /api/rooms/{id}/me/unlock` best-effort so the account page can show the last unlock and
  recent activity; failures never hide the opened result.
- `../crypto/keys.ts`, `../crypto/envelope.ts` - shared WebCrypto helpers imported by key setup
  and the result panel

## Security notes for contributors

- The passphrase, confirmation passphrase and private key are never written to `localStorage`,
  `sessionStorage`, cookies, the URL or logs. After wrapping, setup keeps only a fresh
  non-extractable decrypt key in React state for the room session and drops the generated
  extractable key pair. The key is cleared on lock, sign-out, unmount or account change. The only
  app-owned `localStorage` entries are the local-mode session token and the device-local exchange
  list (room metadata only). The account page fetches account details from the API and stores
  nothing in the browser.
- Cognito tokens are stored by `amazon-cognito-identity-js` with its default storage; the app does
  not roll its own token storage. They are sent to the same-origin BFF and forwarded to the AWS
  API. Deployed password reset uses Cognito's emailed code; local mode returns its reset code to
  the browser only because it has no email sender.
- Do not log request bodies, plaintext, keys or tokens.
- Local mode is a development adapter, not a security boundary: it uses in-memory storage, a fake
  KMS, auto-confirmed local accounts and locally stored HMAC tokens. It must remain off in
  deployed builds (`NEXT_PUBLIC_SEALED_SANTA_LOCAL` unset).
