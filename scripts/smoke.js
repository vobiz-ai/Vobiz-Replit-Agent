// Live smoke test, read-only. Skips when credentials are missing.
//   npm run smoke            -> starts the Vobiz MCP server and calls get_account_balance
//   npm run smoke -- --agent -> also runs one agent turn with OpenAI ("What is my Vobiz account balance?")
import OpenAI from "openai";
import { connectVobiz } from "../src/vobiz-mcp.js";
import { runTurn } from "../src/agent.js";
import { enabledWriteFlags, loadConfig } from "../src/config.js";

if (!process.env.VOBIZ_AUTH_ID || !process.env.VOBIZ_AUTH_TOKEN) {
  console.log("smoke: skipped (set VOBIZ_AUTH_ID and VOBIZ_AUTH_TOKEN to run it)");
  process.exit(0);
}
if (enabledWriteFlags().length) {
  console.error("smoke: refusing to run with write flags on. Unset VOBIZ_ENABLE_* first.");
  process.exit(1);
}

const vobiz = await connectVobiz();
let failed = false;
try {
  const names = vobiz.tools.map((t) => t.name);
  console.log(`smoke: ${names.length} tools listed`);
  for (const writeTool of ["make_call", "send_message"]) {
    if (names.includes(writeTool)) throw new Error(`${writeTool} is exposed in read-only mode`);
  }
  console.log("smoke: read-only check passed (make_call and send_message hidden)");

  const result = await vobiz.callTool("get_account_balance", {});
  if (result.isError) throw new Error(`get_account_balance failed: ${JSON.stringify(result.content)}`);
  // Print only the shape, so account identifiers never land in CI logs.
  const text = result.content.map((c) => c.text ?? "").join("");
  const fields = text.match(/"(currency|balance)"/g) ?? [];
  console.log(`smoke: get_account_balance ok (${text.length} chars, fields: ${[...new Set(fields)].join(", ")})`);

  if (process.argv.includes("--agent")) {
    if (!process.env.OPENAI_API_KEY) throw new Error("--agent needs OPENAI_API_KEY");
    const config = loadConfig();
    const out = await runTurn({
      openai: new OpenAI(),
      vobiz,
      model: config.openaiModel,
      messages: [{ role: "user", content: "What is my Vobiz account balance?" }],
    });
    console.log(`smoke: agent tools used -> ${out.toolCalls.map((c) => c.name).join(", ") || "none"}`);
    console.log(`smoke: agent reply -> ${out.reply}`);
    if (!out.toolCalls.length) throw new Error("the agent answered without calling a Vobiz tool");
  }
  console.log("smoke: passed");
} catch (err) {
  failed = true;
  console.error(`smoke: FAILED: ${err.message}`);
} finally {
  await vobiz.close();
}
process.exit(failed ? 1 : 0);
