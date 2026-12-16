// HTTP routes: the chat page, a health check and the chat API. No framework, just node:http.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";

const INDEX_HTML = new URL("../public/index.html", import.meta.url);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 4000;

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(type.startsWith("application/json") ? JSON.stringify(body) : body);
}

function samePassword(given, expected) {
  const a = Buffer.from(String(given ?? ""));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Request body too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readJson(req) {
  const text = await readBody(req);
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw Object.assign(new Error("Body must be JSON"), { status: 400 });
  }
}

/** Validate the chat history sent by the page. Returns an error string or null. */
export function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return "messages must be a non-empty array";
  if (messages.length > MAX_MESSAGES) return `at most ${MAX_MESSAGES} messages`;
  for (const m of messages) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) return "each message needs role user or assistant";
    if (typeof m.content !== "string" || m.content.length === 0) return "each message needs text content";
    if (m.content.length > MAX_MESSAGE_CHARS) return `messages are limited to ${MAX_MESSAGE_CHARS} characters`;
  }
  if (messages.at(-1).role !== "user") return "the last message must be from the user";
  return null;
}

/**
 * @param {object} opts
 * @param {object} opts.config result of loadConfig()
 * @param {boolean} opts.deployment true when running as a published (public) app
 * @param {string[]} opts.writeFlags enabled write flags, shown on the page
 * @param {(messages: object[]) => Promise<{reply: string, toolCalls: object[]}>} opts.chat
 * @param {() => {ready: boolean, error?: string, toolCount?: number}} opts.status
 * @param {Function} [opts.phone] handler from createPhoneHandler() for POST /voice/*
 */
export function createApp({ config, deployment, writeFlags, chat, status, phone, phoneAnswerUrl = "" }) {
  const needsPassword = Boolean(config.appPassword);
  const lockedDeployment = deployment && !needsPassword;

  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (req.method === "GET" && url.pathname === "/") {
        return send(res, 200, await readFile(INDEX_HTML, "utf8"), "text/html; charset=utf-8");
      }
      if (req.method === "GET" && url.pathname === "/api/health") {
        const s = status();
        return send(res, 200, {
          ok: true,
          vobizReady: s.ready,
          toolCount: s.toolCount ?? 0,
          error: s.error ?? null,
          missingSecrets: config.missing,
          writeFlags,
          passwordRequired: needsPassword,
          lockedDeployment,
          phoneAnswerUrl,
        });
      }
      if (req.method === "POST" && url.pathname === "/api/chat") {
        if (lockedDeployment) {
          return send(res, 403, { error: "This published app has no APP_PASSWORD. Add it in the deployment secrets." });
        }
        if (needsPassword && !samePassword(req.headers["x-app-password"], config.appPassword)) {
          return send(res, 401, { error: "Wrong or missing app password." });
        }
        if (config.missing.length) {
          return send(res, 503, { error: `Add these Replit Secrets, then restart: ${config.missing.join(", ")}` });
        }
        const body = await readJson(req);
        const problem = validateMessages(body.messages);
        if (problem) return send(res, 400, { error: problem });
        const s = status();
        if (!s.ready) return send(res, 503, { error: s.error ?? "Vobiz MCP server is still starting. Try again." });
        return send(res, 200, await chat(body.messages));
      }
      if (req.method === "POST" && phone && url.pathname.startsWith("/voice/")) {
        if (!["/voice/answer", "/voice/turn", "/voice/hangup"].includes(url.pathname)) {
          return send(res, 404, { error: "Not found" });
        }
        const form = new URLSearchParams(await readBody(req));
        const out = await phone({ pathname: url.pathname, query: url.searchParams, headers: req.headers, form });
        return send(res, out.status, out.body, out.type);
      }
      return send(res, 404, { error: "Not found" });
    } catch (err) {
      const code = err.status ?? 500;
      if (code === 500) console.error(err);
      return send(res, code, { error: code === 500 ? `Agent error: ${err.message}` : err.message });
    }
  });
}
