import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp, validateMessages } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const fullEnv = { VOBIZ_AUTH_ID: "MA_XXXXXXXX", VOBIZ_AUTH_TOKEN: "YOUR_AUTH_TOKEN", OPENAI_API_KEY: "sk-test" };

async function withServer(opts, fn) {
  const server = createApp({
    config: loadConfig(opts.env ?? fullEnv),
    deployment: opts.deployment ?? false,
    writeFlags: [],
    status: () => ({ ready: opts.ready ?? true, toolCount: 3 }),
    chat: async (messages) => ({ reply: `echo: ${messages.at(-1).content}`, toolCalls: [] }),
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const chat = (base, body, headers = {}) =>
  fetch(`${base}/api/chat`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

const ask = { messages: [{ role: "user", content: "What is my Vobiz account balance?" }] };

test("serves the chat page and health", async () => {
  await withServer({}, async (base) => {
    const page = await fetch(base + "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Vobiz agent/);
    const health = await (await fetch(base + "/api/health")).json();
    assert.equal(health.vobizReady, true);
    assert.deepEqual(health.missingSecrets, []);
  });
});

test("chat returns the agent reply", async () => {
  await withServer({}, async (base) => {
    const res = await chat(base, ask);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).reply, "echo: What is my Vobiz account balance?");
  });
});

test("chat explains missing Replit Secrets", async () => {
  await withServer({ env: {} }, async (base) => {
    const res = await chat(base, ask);
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /VOBIZ_AUTH_ID, VOBIZ_AUTH_TOKEN, OPENAI_API_KEY/);
  });
});

test("a published app without APP_PASSWORD refuses to chat", async () => {
  await withServer({ deployment: true }, async (base) => {
    assert.equal((await chat(base, ask)).status, 403);
  });
});

test("APP_PASSWORD is enforced", async () => {
  await withServer({ deployment: true, env: { ...fullEnv, APP_PASSWORD: "letmein-123" } }, async (base) => {
    assert.equal((await chat(base, ask)).status, 401);
    assert.equal((await chat(base, ask, { "x-app-password": "wrong" })).status, 401);
    assert.equal((await chat(base, ask, { "x-app-password": "letmein-123" })).status, 200);
  });
});

test("bad bodies are rejected", async () => {
  await withServer({}, async (base) => {
    assert.equal((await chat(base, { messages: [] })).status, 400);
    const raw = await fetch(`${base}/api/chat`, { method: "POST", body: "{nope" });
    assert.equal(raw.status, 400);
  });
});

test("validateMessages rules", () => {
  assert.equal(validateMessages([{ role: "user", content: "hi" }]), null);
  assert.match(validateMessages([{ role: "system", content: "x" }]), /role/);
  assert.match(validateMessages([{ role: "user", content: "hi" }, { role: "assistant", content: "yo" }]), /last message/);
  assert.match(validateMessages([{ role: "user", content: "x".repeat(5000) }]), /limited/);
});
