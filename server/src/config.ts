// Central server configuration. Everything comes from environment variables
// so the same code runs locally and on any host (Render, Fly, a VPS, ...).
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const isProd = process.env.NODE_ENV === "production";

if (isProd && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production");
}

// In development, keep one random secret in ./data so restarts don't log everyone out.
function devSecret() {
  const file = "./data/.dev-jwt-secret";
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  mkdirSync("./data", { recursive: true });
  const s = randomBytes(32).toString("hex");
  writeFileSync(file, s);
  return s;
}

export const config = {
  isProd,
  port: Number(process.env.PORT || 3001),
  // Local file for development; a Turso/libSQL URL (libsql://...) in production.
  databaseUrl: process.env.DATABASE_URL || "file:./data/local.db",
  databaseAuthToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  jwtSecret: process.env.JWT_SECRET || devSecret(),
  // Comma separated list of extra origins allowed to call the API (e.g. a custom domain).
  extraOrigins: (process.env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
  // Folder with the built web client, served by this server in production.
  clientDist: process.env.CLIENT_DIST || "../client/dist",
  appName: process.env.APP_NAME || "Rookery",
};
