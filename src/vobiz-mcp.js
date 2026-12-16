// Starts the Vobiz MCP server (npx -y @vobiz/mcp@<pinned>) over stdio and exposes its tools.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { VOBIZ_MCP_VERSION, buildMcpEnv } from "./config.js";

export async function connectVobiz({ env = process.env } = {}) {
  const transport = new StdioClientTransport({
    command: process.platform === "win32" ? "npx.cmd" : "npx",
    args: ["-y", `@vobiz/mcp@${VOBIZ_MCP_VERSION}`],
    env: buildMcpEnv(env),
    stderr: "inherit",
  });
  const client = new Client({ name: "vobiz-replit-agent", version: "0.1.0" });
  await client.connect(transport);

  const tools = [];
  let cursor;
  do {
    const page = await client.listTools(cursor ? { cursor } : {});
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);

  return {
    tools,
    async callTool(name, args) {
      return client.callTool({ name, arguments: args ?? {} });
    },
    async close() {
      await client.close();
    },
  };
}
