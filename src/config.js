// Reads settings from environment variables (Replit Secrets locally become env vars).
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

/** The @vobiz/mcp version this template is pinned to (kept in package.json). */
export const VOBIZ_MCP_VERSION = pkg.dependencies["@vobiz/mcp"];

/** Flags that let the agent spend money or change the account. Off unless you set them. */
export const WRITE_FLAGS = ["VOBIZ_ENABLE_CALLS", "VOBIZ_ENABLE_MESSAGING", "VOBIZ_ENABLE_PROVISIONING"];

// System variables the npx child process needs to find Node and its cache.
const SYSTEM_VARS = ["PATH", "HOME", "USER", "TMPDIR", "TEMP", "TMP", "SystemRoot", "APPDATA", "LOCALAPPDATA",
  "npm_config_cache", "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "NIX_PATH", "NIX_PROFILES", "SSL_CERT_FILE"];

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 3000,
    host: env.HOST || "0.0.0.0",
    openaiModel: env.OPENAI_MODEL || "gpt-5-mini",
    maxToolRounds: Number(env.MAX_TOOL_ROUNDS) || 8,
    appPassword: env.APP_PASSWORD || "",
    isReplitDeployment: env.REPLIT_DEPLOYMENT === "1",
    missing: ["VOBIZ_AUTH_ID", "VOBIZ_AUTH_TOKEN", "OPENAI_API_KEY"].filter((k) => !env[k]),
  };
}

/**
 * Environment for the Vobiz MCP child process: system variables plus VOBIZ_* settings only.
 * OPENAI_API_KEY and other secrets never reach the child.
 */
export function buildMcpEnv(env = process.env) {
  const out = {};
  for (const key of SYSTEM_VARS) if (env[key]) out[key] = env[key];
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith("VOBIZ_") && value !== undefined && value !== "") out[key] = value;
  }
  // Read-only by default: unless you turn on a write flag (or set VOBIZ_READ_ONLY=false yourself),
  // the server registers only tools annotated read-only, so the model never sees call/message/change tools.
  if (out.VOBIZ_READ_ONLY === undefined && enabledWriteFlags(env).length === 0) out.VOBIZ_READ_ONLY = "true";
  return out;
}

/** Which write flags are switched on (for the banner on the page). */
export function enabledWriteFlags(env = process.env) {
  return WRITE_FLAGS.filter((k) => String(env[k]).toLowerCase() === "true");
}
