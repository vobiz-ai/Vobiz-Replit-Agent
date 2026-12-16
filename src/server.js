// Entry point: `npm start` (Run button) or `npm run start:deploy` (published app).
import OpenAI from "openai";
import { createApp } from "./app.js";
import { runTurn } from "./agent.js";
import { connectVobiz } from "./vobiz-mcp.js";
import { VOBIZ_MCP_VERSION, enabledWriteFlags, loadConfig } from "./config.js";

const config = loadConfig();
const deployment = process.argv.includes("--deployment") || config.isReplitDeployment;
const writeFlags = enabledWriteFlags();
const state = { ready: false, error: undefined, vobiz: undefined };

async function startVobiz() {
  if (config.missing.length) {
    state.error = `Add these Replit Secrets, then restart: ${config.missing.join(", ")}`;
    console.warn(state.error);
    return;
  }
  try {
    console.log(`Starting Vobiz MCP server (@vobiz/mcp@${VOBIZ_MCP_VERSION})...`);
    state.vobiz = await connectVobiz();
    state.ready = true;
    console.log(`Vobiz MCP ready with ${state.vobiz.tools.length} tools.` +
      (writeFlags.length ? ` Write tools enabled: ${writeFlags.join(", ")}` : " Read-only mode."));
  } catch (err) {
    state.error = `Could not start the Vobiz MCP server: ${err.message}`;
    console.error(state.error);
  }
}

const openai = config.missing.includes("OPENAI_API_KEY") ? undefined : new OpenAI();

const server = createApp({
  config,
  deployment,
  writeFlags,
  status: () => ({ ready: state.ready, error: state.error, toolCount: state.vobiz?.tools.length }),
  chat: (messages) =>
    runTurn({ openai, vobiz: state.vobiz, messages, model: config.openaiModel, maxToolRounds: config.maxToolRounds }),
});

server.listen(config.port, config.host, () => {
  console.log(`Vobiz agent listening on http://${config.host}:${config.port}`);
  startVobiz();
});

async function shutdown() {
  server.close();
  await state.vobiz?.close().catch(() => {});
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
