import path from "node:path";
import type { NextConfig } from "next";

// The shared crypto/ modules live one level above web/, so Turbopack's root must cover both.
const workspaceRoot = path.resolve(import.meta.dirname, "..");

// Next dev uses an eval-based refresh runtime; production keeps the tighter policy.
const isDev = process.env.NODE_ENV === "development";
const scriptSrc = isDev ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";
// The browser talks directly to Cognito for SRP auth and token refresh, so connect-src must
// include the user pool's regional endpoint.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src ${scriptSrc}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://cognito-idp.ap-south-1.amazonaws.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// The app runs as a Next.js server on Amplify Hosting: the /api route handler proxies the AWS
// HTTP API, so the API URL stays server-side and API Gateway needs no CORS configuration.
const nextConfig: NextConfig = {
  // Allow the build to compile TypeScript modules imported from outside web/.
  // Loader evaluation runs in worker threads: spawning pooled Node processes fails with ENOENT
  // under this Linux/WSL setup, and Node 22 keeps the worker-thread strategy.
  experimental: {
    externalDir: true,
    agentUpgrade: false,
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  // Keep Next dev from generating an extra AGENTS.md inside web/; the repo has one at the root.
  agentRules: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; frame-ancestors 'none'",
          },
        ],
      },
    ];
  },
  turbopack: {
    root: workspaceRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
