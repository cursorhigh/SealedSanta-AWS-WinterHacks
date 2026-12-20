# Deploying Sealed Santa

Everything is built and tested locally first. This guide covers the AWS deployment:
SAM backend in `ap-south-1`, Amplify Hosting for the Next.js server app (including the
same-origin `/api` BFF proxy), and the demo proof steps.

## 0. Prerequisites

- Node.js 22, AWS CLI configured for `ap-south-1` (`aws configure`), and AWS SAM CLI
  (`sam --version`).
- Root dependencies installed (`npm install` in the repo root). SAM's esbuild bundler looks for
  the `esbuild` executable on `PATH`, so add the local `.bin` directory before `sam build`:
  `export PATH="$PWD/node_modules/.bin:$PATH"` (PowerShell:
  `$env:Path = "$PWD\node_modules\.bin;$env:Path"`).
- A GitHub (or other supported Git provider) repository containing this project, connected to
  Amplify Hosting.
- A Cognito user pool is created by the stack. There is no email sending configuration in the
  stack, so for demos create and confirm users with the CLI (section 4).

## 1. Deploy the backend

From the repo root:

```bash
npm install
export PATH="$PWD/node_modules/.bin:$PATH"   # PowerShell: $env:Path = "$PWD\node_modules\.bin;$env:Path"
sam build
sam deploy --guided
```

Suggested answers for `sam deploy --guided`:

| Prompt | Value |
| --- | --- |
| Stack Name | `sealed-santa` |
| AWS Region | `ap-south-1` |
| Confirm changes before deploy | `Y` |
| Allow SAM CLI IAM role creation | `Y` |
| Disable rollback | `N` |
| Save arguments to configuration file | `Y` |
| `AlertEmail` | optional email for alarm notifications; leave empty to create alarms without notifications |

There is no Amplify domain parameter: browsers no longer call the HTTP API directly, so the API
has no CORS configuration to update after the web app is deployed.

The template creates:

- a Cognito user pool (deletion protection active, retained on stack deletion) and a public app
  client (no secret, SRP auth only, token revocation enabled, 1-hour ID/access tokens, 7-day
  refresh tokens, 5-minute auth sessions; MFA is not enabled),
- the single DynamoDB table (on-demand, `PK`/`SK`, point-in-time recovery enabled, retained on
  stack deletion, TTL enabled on `expiresAt` for 90-day account activity),
- one KMS symmetric key (retained on stack deletion with the table and user pool) whose key
  policy lets only the Preferences, Draw and Repair Lambda roles encrypt and only the Draw and
  Repair roles decrypt, requiring `roomId` and `memberSub` encryption-context keys,
- seven least-privilege Lambda functions with reserved concurrency caps and their roles; table
  policies grant only the item-level DynamoDB actions each function uses (transactions are
  authorized by `PutItem`, `UpdateItem`, `DeleteItem` and `ConditionCheckItem`, not by a separate
  transaction action), and only the Account function can read and write user account records
  without KMS access,
- the HTTP API with the Cognito JWT authorizer, no CORS configuration, throttling (default burst
  50 / rate 20; draw and drop burst 5 / rate 2), privacy-preserving access logs and a CloudWatch
  alarm set with an SNS topic for optional email alerts.

If you deployed without `AlertEmail`, you can subscribe an address later:

```bash
TOPIC_ARN=$(aws cloudformation describe-stacks --stack-name sealed-santa --region ap-south-1 \
  --query "Stacks[0].Outputs[?OutputKey=='AlertTopicArn'].OutputValue" --output text)
aws sns subscribe --topic-arn "$TOPIC_ARN" --protocol email --notification-endpoint you@example.com
```

If `AlertEmail` is set, confirm the SNS subscription email before alarms can notify you.

Show the outputs:

```bash
sam list stack-outputs --stack-name sealed-santa --region ap-south-1
```

or:

```bash
aws cloudformation describe-stacks \
  --stack-name sealed-santa \
  --region ap-south-1 \
  --query 'Stacks[0].Outputs' \
  --output table
```

| Output | Used as |
| --- | --- |
| `ApiUrl` | `SEALED_SANTA_API_URL` (server-only Amplify env var; the output has no stage path and no trailing slash) |
| `UserPoolId` | `NEXT_PUBLIC_USER_POOL_ID` |
| `UserPoolClientId` | `NEXT_PUBLIC_CLIENT_ID` |
| `TableName` | `scripts/inspect-table.ts` argument |
| `KmsKeyId` | reference only; the web app never calls KMS |

## 2. Deploy the web app with Amplify Hosting

The web app is a Next.js server app, not a static export. The browser calls the same-origin
`/api/...` Route Handler (`web/app/api/[...path]/route.ts`), which forwards allowlisted requests
to the HTTP API with the caller's Cognito token. Amplify must host it as a server-rendered app
with Amplify Hosting compute (platform `WEB_COMPUTE`), not as a static site.

The repository root contains `amplify.yml` for a monorepo build:

```yaml
version: 1
applications:
  - appRoot: web
    frontend:
      phases:
        preBuild:
          commands:
            - nvm use 22
            - npm ci
        build:
          commands:
            - npm run build
      artifacts:
        baseDirectory: .next
        files:
          - '**/*'
```

- `appRoot: web` tells Amplify that the Next.js app lives in `web/`, so `npm ci` and
  `npm run build` run inside `web/`.
- `baseDirectory: .next` marks the output as a Next.js server build. This is the setting Amplify
  documents for Next.js SSR (`WEB_COMPUTE`) apps; a static export would use `out`.
- `nvm use 22` pins the build to the Node 22 line declared in `.nvmrc` and `web/package.json`
  `engines`. If the Amplify build image does not include Node 22, add a step to install it or
  select Node 22 in the build settings.
- `amplify.yml` `appRoot` must match the `AMPLIFY_MONOREPO_APP_ROOT` environment variable. When
  you connect the repository in the console and tick **My app is a monorepo**, Amplify sets it
  automatically to `web`. If you create the app any other way (or edit an existing app), add
  `AMPLIFY_MONOREPO_APP_ROOT=web` manually under **Hosting > Environment variables**.

Steps:

1. Push the repository to GitHub.
2. In the AWS Console open Amplify Hosting, choose **Create new app**, connect the GitHub
   repository and the `main` branch. Tick **My app is a monorepo** and enter `web` as the app
   root, or set `AMPLIFY_MONOREPO_APP_ROOT=web` manually later. Amplify reads `amplify.yml` from
   the repository root.
3. When asked for a service role, let Amplify create one or select an existing role. Amplify
   Hosting compute uses the app's service role to manage the SSR compute resources for the
   Next.js server.
4. Add the environment variables (for all branches, or at least the deployed branch):

   | Variable | Scope | Value |
   | --- | --- | --- |
   | `SEALED_SANTA_API_URL` | Server only, runtime | the stack's `ApiUrl` |
   | `NEXT_PUBLIC_USER_POOL_ID` | Browser, build time | the stack's `UserPoolId` |
   | `NEXT_PUBLIC_CLIENT_ID` | Browser, build time | the stack's `UserPoolClientId` |
   | `AMPLIFY_MONOREPO_APP_ROOT` | Build time | `web` (set automatically if the console asked for the monorepo root; set it manually otherwise) |

Do not set `NEXT_PUBLIC_SEALED_SANTA_LOCAL` in Amplify. That flag is for local development only
and switches the app to in-memory storage, fake KMS and local accounts.

   `NEXT_PUBLIC_*` values are inlined into the browser bundle at build time, so changing one
   requires a new Amplify build. `SEALED_SANTA_API_URL` is read at runtime by the `/api` Route
   Handler and is never exposed to the browser; after changing it, start a new deployment so the
   server runtime picks it up.
5. Save and deploy. Confirm in **App settings > General** that the platform is `WEB_COMPUTE`
   (Amplify detects Next.js from the `next build` script in `web/package.json`), and in the
   build log that the `/api/[...path]` route is compiled as server code, not exported as static
   files.
6. Amplify gives the app a domain such as `https://main.d1a2b3c4d5e6f7.amplifyapp.com`. No
   backend redeploy is needed: the API has no CORS configuration and the browser only calls this
   same-origin domain.

### 2.1 Verify security headers after deploy

After the first deploy, check the headers on both the app page and the BFF proxy:

```bash
APP=https://main.d1a2b3c4d5e6f7.amplifyapp.com
curl -sI "$APP/" | grep -iE 'content-security-policy|strict-transport-security|referrer-policy|x-content-type-options|x-frame-options|permissions-policy'
curl -sI "$APP/api/rooms/aaaaaaaaaaaaaaaaaaaaaa" | grep -iE 'cache-control|x-content-type-options|referrer-policy|content-security-policy'
```

The page should show CSP, HSTS, `referrer-policy: no-referrer`, `x-content-type-options: nosniff`,
`x-frame-options: DENY` and a restrictive `permissions-policy`; it must not show `x-powered-by`.
The BFF request without an Authorization header should return 401 and still carry `no-store`,
`nosniff`, `no-referrer` and its `default-src 'none'` CSP. CSP and headers are set in
`web/next.config.ts`; the BFF adds them in `web/app/api/[...path]/route.ts`.

Notes:

- Only the route handler calls the HTTP API, server-to-server over HTTPS, so there is no browser
  origin or CORS setup to maintain. A custom domain on Amplify needs no backend change either.
- AWS's public Amplify Hosting documentation currently describes Next.js 12 through 15 on
  Hosting compute; this app tracks Next.js 16. Verify the first deploy detects the SSR platform
  and route handler, and check Amplify's supported-version notes if the build reports an
  unsupported Next.js version.
- Amplify Hosting compute (SSR) is billed separately from static hosting by request/compute
  usage; static export is no longer used. See **Tear down** below to avoid charges after judging.

## 3. Run the web app locally against AWS

```bash
cd web
npm install
cp .env.example .env.local
# fill the three values from the stack outputs
npm run dev
```

`web/.env.local`:

| Variable | Value |
| --- | --- |
| `SEALED_SANTA_API_URL` | the stack's `ApiUrl` (server-only; read by the `/api` route handler, never sent to the browser) |
| `NEXT_PUBLIC_USER_POOL_ID` | the stack's `UserPoolId` |
| `NEXT_PUBLIC_CLIENT_ID` | the stack's `UserPoolClientId` |

Open `http://localhost:3000`. The `/api/...` BFF route runs inside `next dev` and forwards to
the deployed HTTP API. Nothing else needs configuring for local origin `http://localhost:3000`;
the API has no CORS configuration and `SEALED_SANTA_API_URL` may be `http://localhost:...` only
for a local API.

### 3.1 Local-only mode without AWS

To run the whole flow locally without AWS credentials, set
`NEXT_PUBLIC_SEALED_SANTA_LOCAL=true` in `web/.env.local` and leave the three AWS values blank.
Local mode provides auto-confirmed local accounts and a forgot-password flow whose six-digit reset
code is shown on screen (`/api/local-auth/...`), and dispatches the same-origin `/api/...`
allowlist to the real backend handlers with the in-memory repository and fake KMS. All data resets
when the server restarts. Never set this flag on Amplify or any deployed site: the app fails the
Amplify build if the flag is present in its build environment.

To check the production server build locally:

```bash
cd web
npm run build
npm run start
```

## 4. Demo users

Anyone can sign up in the web app with email and password and confirm with the emailed code.
Cognito's default email sender is rate limited, so for a live demo prefer creating users from
the CLI and confirming them without email:

```bash
POOL_ID=<UserPoolId from stack outputs>
CLIENT_ID=<UserPoolClientId from stack outputs>

aws cognito-idp sign-up \
  --client-id "$CLIENT_ID" \
  --username santa1@example.com \
  --password 'DemoPass123' \
  --user-attributes Name=email,Value=santa1@example.com

aws cognito-idp admin-confirm-sign-up \
  --user-pool-id "$POOL_ID" \
  --username santa1@example.com
```

Repeat for the other demo accounts, then sign in with those credentials in the web app. If a
demo account forgets its password, use Forgot password? in the app to receive a Cognito reset code
by email (Cognito's default sender is rate limited), or reset it from the CLI:

```bash
aws cognito-idp admin-set-user-password \
  --user-pool-id "$POOL_ID" \
  --username santa1@example.com \
  --password 'NewDemoPass123' \
  --permanent
```

Resetting an account password does not change or recover anyone's result passphrase.

## 5. Demo proof: the table only holds ciphertext

After a demo room has been drawn, scan the table and show every item:

```bash
npx tsx scripts/inspect-table.ts <TableName> --region ap-south-1
```

You will see metadata items (`ROOM#.../META`, member items), public JWKs, wrapped private keys,
KMS ciphertext blobs for preferences and the assignment, sealed envelopes, and per-user account
records (room membership index, activity events and last-unlock profile). None of the items
contain a wishlist, exclusion list, plaintext assignment or plaintext envelope payload. Run the
same command before and after a draw to show the difference.

## 6. Tear down

To stop any AWS charges after judging:

```bash
sam delete --stack-name sealed-santa --region ap-south-1
```

The DynamoDB table, Cognito user pool and KMS key use `Retain` deletion policies, so `sam delete`
leaves them behind. Copy the `KmsKeyId` output before deleting the stack if you want to remove
the retained key later: a retained KMS key stays enabled and billed until you schedule its
deletion:

```bash
aws kms schedule-key-deletion --key-id <KmsKeyId> --pending-window-in-days 7 --region ap-south-1
```

Only do that once you no longer need the retained ciphertext, because the table cannot be
decrypted without the key. Cognito deletion protection must be disabled before deleting the
user pool; delete the table and pool manually in the AWS console or CLI if you no longer need
the demo data. Also check that the API access log group and SNS topic/alarms are removed (they
belong to the stack and are deleted normally).

Delete the Amplify app in the Amplify console as well if you no longer need it: the
`WEB_COMPUTE` app keeps server-side rendering compute provisioned, which can incur AWS charges
even when nobody is using the demo.
