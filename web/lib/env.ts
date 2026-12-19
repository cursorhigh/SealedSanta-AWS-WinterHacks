export interface AppConfig {
  userPoolId: string;
  clientId: string;
  localMode: boolean;
}

// Next inlines NEXT_PUBLIC_* values at build time, so these reads are safe in the browser and
// resolve to empty strings when no .env file was present during the build. The backend API URL
// is server-only and read by the /api route handler.
export function readConfig(): AppConfig {
  return {
    userPoolId: (process.env.NEXT_PUBLIC_USER_POOL_ID ?? "").trim(),
    clientId: (process.env.NEXT_PUBLIC_CLIENT_ID ?? "").trim(),
    localMode: process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL === "true",
  };
}

export function isConfigComplete(config: AppConfig = readConfig()): boolean {
  return config.localMode || (config.userPoolId !== "" && config.clientId !== "");
}
