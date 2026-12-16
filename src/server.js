// Entry point: `npm start` (Run button) or `npm run start:deploy` (published app).
import OpenAI from "openai";
import { createApp } from "./app.js";
import { runTurn } from "./agent.js";
import { PHONE_INSTRUCTIONS, createPhoneHandler, loadPhoneConfig, readOnlyView } from "./phone.js";
import { connectVobiz } from "./vobiz-mcp.js";
import { VOBIZ_MCP_VERSION, enabledWriteFlags, loadConfig } from "./config.js";

const config = loadConfig();
const deployment = process.argv.includes("--deployment") || config.isReplitDeployment;
const writeFlags = enabledWriteFlags();
const phoneConfig = loadPhoneConfig();
const answerUrl = phoneConfig.publicUrl ? `${phoneConfig.publicUrl}/voice/answer` : "";
const state = { ready: false, error: undefined, vobiz: undefined };

async function startVobiz() {
  if (config.missing.length) {
    state.error = `Add these Replit Secrets, then restart: ${config.missing.join(", ")}`;
    console.warn(state.error);
    return;
  }
  try {
    console.log(`Starting Vobiz MCP server (@vobiz/mcp@${VOBIZ_MCP_VERSION})...`);
    // Outbound calls placed through make_call default to this app's phone agent.
    const env = { ...process.env };
    if (answerUrl && !env.VOBIZ_DEFAULT_ANSWER_URL) env.VOBIZ_DEFAULT_ANSWER_URL = answerUrl;
    state.vobiz = await connectVobiz({ env });
    state.ready = true;
    console.log(`Vobiz MCP ready with ${state.vobiz.tools.length} tools.` +
      (writeFlags.length ? ` Write tools enabled: ${writeFlags.join(", ")}` : " Read-only mode."));
  } catch (err) {
    state.error = `Could not start the Vobiz MCP server: ${err.message}`;
    console.error(state.error);
  }
}

const openai = config.missing.includes("OPENAI_API_KEY") ? undefined : new OpenAI();

const phone = createPhoneHandler({
  phone: phoneConfig,
  deployment,
  agentTurn: async (messages) => {
    if (!state.ready) throw new Error(state.error ?? "Vobiz MCP server is still starting");
    return runTurn({
      openai,
      vobiz: readOnlyView(state.vobiz),
      messages,
      model: config.openaiModel,
      maxToolRounds: Math.min(config.maxToolRounds, 4),
      instructions: PHONE_INSTRUCTIONS,
    });
  },
});

const server = createApp({
  config,
  deployment,
  writeFlags,
  phone,
  phoneAnswerUrl: answerUrl,
  status: () => ({ ready: state.ready, error: state.error, toolCount: state.vobiz?.tools.length }),
  chat: (messages) =>
    runTurn({ openai, vobiz: state.vobiz, messages, model: config.openaiModel, maxToolRounds: config.maxToolRounds }),
});

server.listen(config.port, config.host, () => {
  console.log(`Vobiz agent listening on http://${config.host}:${config.port}`);
  console.log(answerUrl ? `Phone agent answer URL: ${answerUrl}` : "Phone agent: set PUBLIC_URL to enable calls.");
  startVobiz();
});

async function shutdown() {
  server.close();
  await state.vobiz?.close().catch(() => {});
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
