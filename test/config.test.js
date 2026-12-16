import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VOBIZ_MCP_VERSION, buildMcpEnv, enabledWriteFlags, loadConfig } from "../src/config.js";

test("the Vobiz MCP version is pinned exactly", () => {
  assert.match(VOBIZ_MCP_VERSION, /^\d+\.\d+\.\d+$/);
});

test("the MCP child gets VOBIZ_* and system vars, never the OpenAI key", () => {
  const env = buildMcpEnv({
    PATH: "/bin",
    HOME: "/home/runner",
    VOBIZ_AUTH_ID: "MA_XXXXXXXX",
    VOBIZ_AUTH_TOKEN: "YOUR_AUTH_TOKEN",
    VOBIZ_EMPTY: "",
    OPENAI_API_KEY: "sk-test",
    APP_PASSWORD: "secret",
  });
  assert.deepEqual(env, {
    PATH: "/bin",
    HOME: "/home/runner",
    VOBIZ_AUTH_ID: "MA_XXXXXXXX",
    VOBIZ_AUTH_TOKEN: "YOUR_AUTH_TOKEN",
    VOBIZ_READ_ONLY: "true",
  });
});

test("read-only by default: no write flag is added when none is set", () => {
  const env = buildMcpEnv({ PATH: "/bin", VOBIZ_AUTH_ID: "MA_XXXXXXXX" });
  assert.equal(env.VOBIZ_ENABLE_CALLS, undefined);
  assert.equal(env.VOBIZ_READ_ONLY, "true");
  assert.equal(buildMcpEnv({ VOBIZ_ENABLE_CALLS: "true" }).VOBIZ_READ_ONLY, undefined);
  assert.equal(buildMcpEnv({ VOBIZ_READ_ONLY: "false" }).VOBIZ_READ_ONLY, "false");
  assert.deepEqual(enabledWriteFlags({}), []);
  assert.deepEqual(enabledWriteFlags({ VOBIZ_ENABLE_CALLS: "TRUE", VOBIZ_ENABLE_MESSAGING: "false" }), ["VOBIZ_ENABLE_CALLS"]);
});

test("loadConfig reports missing secrets and Replit deployment", () => {
  const c = loadConfig({ VOBIZ_AUTH_ID: "MA_XXXXXXXX", REPLIT_DEPLOYMENT: "1" });
  assert.deepEqual(c.missing, ["VOBIZ_AUTH_TOKEN", "OPENAI_API_KEY"]);
  assert.equal(c.isReplitDeployment, true);
  assert.equal(c.port, 3000);
  assert.equal(c.host, "0.0.0.0");
});

test(".replit runs on Node 22, maps port 3000 to 80 and has a deployment section", () => {
  const replit = readFileSync(new URL("../.replit", import.meta.url), "utf8");
  assert.match(replit, /modules = \["nodejs-22"\]/);
  assert.match(replit, /localPort = 3000\s+externalPort = 80/);
  assert.match(replit, /\[deployment\][\s\S]*run = \["npm", "run", "start:deploy"\]/);
});
