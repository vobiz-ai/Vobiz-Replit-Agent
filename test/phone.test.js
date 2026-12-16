import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import {
  CallMemory, createPhoneHandler, escapeXml, gatherXml, isGoodbye, loadPhoneConfig, readOnlyView, toSpeech,
  verifyVobizSignature,
} from "../src/phone.js";

const PUBLIC_URL = "https://agent.example.com";
const TOKEN = "YOUR_AUTH_TOKEN";
const env = { VOBIZ_AUTH_ID: "MA_XXXXXXXX", VOBIZ_AUTH_TOKEN: TOKEN, OPENAI_API_KEY: "sk-test", PUBLIC_URL };

/** Minimal well-formedness check: every tag closes in order, attributes are quoted. */
function assertWellFormed(xml) {
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, "");
  const stack = [];
  for (const [, close, name, attrs, self] of body.matchAll(/<(\/?)([A-Za-z]+)([^>]*?)(\/?)>/g)) {
    if (attrs) assert.match(attrs, /^(\s+[A-Za-z]+="[^"<]*")*\s*$/, `bad attributes on <${name}>`);
    if (self) continue;
    if (close) assert.equal(stack.pop(), name, `mismatched </${name}>`);
    else stack.push(name);
  }
  assert.deepEqual(stack, [], "unclosed tags");
  assert.doesNotMatch(body.replace(/<[^>]+>/g, ""), /[<>]|&(?!(lt|gt|amp|apos|quot);)/, "unescaped text");
}

function sign(url, nonce = Math.random().toString(36).slice(2)) {
  return {
    "x-vobiz-signature-v3": createHmac("sha256", TOKEN).update(`${url}.${nonce}`).digest("base64"),
    "x-vobiz-signature-v3-nonce": nonce,
  };
}

async function withPhoneServer(agentTurn, fn, extraEnv = {}) {
  const fullEnv = { ...env, ...extraEnv };
  const phone = createPhoneHandler({ phone: loadPhoneConfig(fullEnv), deployment: false, agentTurn });
  const server = createApp({
    config: loadConfig(fullEnv), deployment: false, writeFlags: [], phone,
    status: () => ({ ready: true }), chat: async () => ({ reply: "", toolCalls: [] }),
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, fields, { signed = true } = {}) => {
    const headers = { "content-type": "application/x-www-form-urlencoded", ...(signed ? sign(PUBLIC_URL + path.split("?")[0]) : {}) };
    const res = await fetch(base + path, { method: "POST", headers, body: new URLSearchParams(fields) });
    return { status: res.status, type: res.headers.get("content-type"), xml: await res.text() };
  };
  try {
    await fn(post);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

test("answer XML: speech Gather with documented attributes, then a Redirect", () => {
  const xml = gatherXml({ publicUrl: PUBLIC_URL + "/", say: "Hi & welcome", language: "en-US", voice: "WOMAN", executionTimeout: 10 });
  assertWellFormed(xml);
  assert.match(xml, /<Gather action="https:\/\/agent\.example\.com\/voice\/turn" method="POST" inputType="speech" speechEndTimeout="auto" finishOnKey="none" language="en-US" executionTimeout="10">/);
  assert.doesNotMatch(xml, /\stimeout=/);
  assert.match(xml, /<Speak voice="WOMAN" language="en-US">Hi &amp; welcome<\/Speak>/);
  assert.match(xml, /<Redirect method="POST">https:\/\/agent\.example\.com\/voice\/answer\?noinput=1<\/Redirect>/);
});

test("helpers: escaping, speech cleanup, goodbye detection", () => {
  assert.equal(escapeXml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;");
  assert.equal(toSpeech("**Balance:** ₹100 see https://x.y/z"), "Balance: ₹100 see");
  assert.ok(toSpeech("word ".repeat(500)).length <= 601);
  assert.ok(isGoodbye("ok thanks, goodbye"));
  assert.ok(!isGoodbye("what is my balance"));
});

test("signature V3 verification", () => {
  const url = PUBLIC_URL + "/voice/answer";
  assert.equal(verifyVobizSignature(sign(url, "n1"), url, TOKEN).valid, true);
  assert.equal(verifyVobizSignature(sign(url, "n1"), url, "other-token").valid, false);
  assert.equal(verifyVobizSignature({}, url, TOKEN).present, false);
});

test("readOnlyView hides and refuses write tools", async () => {
  const view = readOnlyView({
    tools: [{ name: "get_account_balance", annotations: { readOnlyHint: true } }, { name: "make_call", annotations: { readOnlyHint: false } }],
    callTool: async () => ({ content: [{ type: "text", text: "ok" }] }),
  });
  assert.deepEqual(view.tools.map((t) => t.name), ["get_account_balance"]);
  assert.equal((await view.callTool("make_call", {})).isError, true);
  assert.equal((await view.callTool("get_account_balance", {})).content[0].text, "ok");
});

test("a call: greeting, two turns with memory per CallUUID, goodbye hangs up", async () => {
  const seen = [];
  const agentTurn = async (messages) => {
    seen.push(messages.map((m) => `${m.role}:${m.content}`));
    return { reply: messages.length === 1 ? "Your balance is **100 rupees**." : "You asked about your balance before." };
  };
  await withPhoneServer(agentTurn, async (post) => {
    const call = { CallUUID: "call-1", From: "+911234567890", To: "+919876543210", Direction: "inbound" };
    const answer = await post("/voice/answer", call);
    assert.equal(answer.status, 200);
    assert.match(answer.type, /application\/xml/);
    assertWellFormed(answer.xml);
    assert.match(answer.xml, /your Vobiz assistant/);

    const t1 = await post("/voice/turn", { ...call, InputType: "speech", Speech: "What is my balance?" });
    assertWellFormed(t1.xml);
    assert.match(t1.xml, /<Speak[^>]*>Your balance is 100 rupees\.<\/Speak>/);
    assert.match(t1.xml, /<Gather /);

    // another call in parallel has its own memory
    await post("/voice/turn", { CallUUID: "call-2", Speech: "Hello" });

    const t2 = await post("/voice/turn", { ...call, Speech: "What did I ask?" });
    assert.match(t2.xml, /You asked about your balance before\./);
    assert.deepEqual(seen[2], [
      "user:What is my balance?",
      "assistant:Your balance is 100 rupees.",
      "user:What did I ask?",
    ]);

    const bye = await post("/voice/turn", { ...call, Speech: "Thanks, goodbye" });
    assertWellFormed(bye.xml);
    assert.match(bye.xml, /<Hangup\/>/);
    assert.doesNotMatch(bye.xml, /<Gather/);
  });
});

test("silence reprompts once, then hangs up; hangup clears memory", async () => {
  await withPhoneServer(async () => ({ reply: "x" }), async (post) => {
    const first = await post("/voice/turn", { CallUUID: "c", Speech: "" });
    assert.match(first.xml, /didn&apos;t catch that/);
    assert.match(first.xml, /<Gather /);
    const second = await post("/voice/answer?noinput=1", { CallUUID: "c" });
    assert.match(second.xml, /<Hangup\/>/);
    const hangup = await post("/voice/hangup", { CallUUID: "c" });
    assert.equal(hangup.status, 200);
  });
});

test("ends the call after PHONE_MAX_TURNS", async () => {
  await withPhoneServer(async () => ({ reply: "Sure." }), async (post) => {
    const t1 = await post("/voice/turn", { CallUUID: "m", Speech: "one" });
    assert.match(t1.xml, /<Gather /);
    const t2 = await post("/voice/turn", { CallUUID: "m", Speech: "two" });
    assert.match(t2.xml, /Sure\. That&apos;s all the time we have on this call\. Goodbye\.[\s\S]*<Hangup\/>/);
  }, { PHONE_MAX_TURNS: "2" });
});

test("unsigned, badly signed and replayed webhooks are rejected", async () => {
  let calls = 0;
  await withPhoneServer(async () => ({ reply: (calls++, "x") }), async (post) => {
    assert.equal((await post("/voice/turn", { CallUUID: "s", Speech: "hi" }, { signed: false })).status, 403);
    assert.equal(calls, 0);
  });
  const phone = createPhoneHandler({ phone: loadPhoneConfig(env), deployment: false, agentTurn: async () => ({ reply: "x" }) });
  const form = new URLSearchParams({ CallUUID: "s" });
  const headers = sign(PUBLIC_URL + "/voice/answer", "fixed-nonce");
  assert.equal((await phone({ pathname: "/voice/answer", query: new URLSearchParams(), headers, form })).status, 200);
  assert.equal((await phone({ pathname: "/voice/answer", query: new URLSearchParams(), headers, form })).status, 403);
  const bad = { ...headers, "x-vobiz-signature-v3-nonce": "other" };
  assert.equal((await phone({ pathname: "/voice/answer", query: new URLSearchParams(), headers: bad, form })).status, 403);
});

test("signature check cannot be switched off on a published app", async () => {
  const cfg = loadPhoneConfig({ ...env, VOBIZ_WEBHOOK_SIGNATURE: "off" });
  const dev = createPhoneHandler({ phone: cfg, deployment: false, agentTurn: async () => ({ reply: "x" }) });
  const pub = createPhoneHandler({ phone: cfg, deployment: true, agentTurn: async () => ({ reply: "x" }) });
  const req = { pathname: "/voice/answer", query: new URLSearchParams(), headers: {}, form: new URLSearchParams() };
  assert.equal((await dev(req)).status, 200);
  assert.equal((await pub(req)).status, 403);
});

test("PUBLIC_URL falls back to the Replit dev domain", () => {
  assert.equal(loadPhoneConfig({ REPLIT_DEV_DOMAIN: "abc.replit.dev" }).publicUrl, "https://abc.replit.dev");
  assert.equal(loadPhoneConfig({ PUBLIC_URL: "https://x.example/", REPLIT_DEV_DOMAIN: "abc.replit.dev" }).publicUrl, "https://x.example");
  assert.equal(new CallMemory().get("a").turns, 0);
});
