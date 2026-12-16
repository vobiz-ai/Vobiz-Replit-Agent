import { test } from "node:test";
import assert from "node:assert/strict";
import { runTurn, toOpenAITools, toolResultToText } from "../src/agent.js";

const mcpTools = [
  {
    name: "get_account_balance",
    description: "Get the balance",
    inputSchema: { $schema: "http://json-schema.org/draft-07/schema#", type: "object", properties: { currency: { type: "string" } } },
  },
  { name: "list_phone_numbers", description: "List numbers" },
];

test("MCP tools become OpenAI function tools", () => {
  const tools = toOpenAITools(mcpTools);
  assert.equal(tools.length, 2);
  assert.deepEqual(tools[0], {
    type: "function",
    function: {
      name: "get_account_balance",
      description: "Get the balance",
      parameters: { type: "object", properties: { currency: { type: "string" } } },
    },
  });
  assert.deepEqual(tools[1].function.parameters, { type: "object", properties: {} });
});

test("tool results are flattened, errors flagged and long output truncated", () => {
  assert.equal(toolResultToText({ content: [{ type: "text", text: "a" }, { type: "image" }] }), "a\n[image content omitted]");
  assert.equal(toolResultToText({ isError: true, content: [{ type: "text", text: "bad" }] }), "Tool error: bad");
  assert.equal(toolResultToText({ content: [], structuredContent: { x: 1 } }), '{"x":1}');
  assert.match(toolResultToText({ content: [{ type: "text", text: "x".repeat(30000) }] }), /\[truncated\]$/);
});

const toolCall = (name, args = "{}") => ({
  choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name, arguments: args } }] } }],
});
const answer = (text) => ({ choices: [{ message: { role: "assistant", content: text } }] });

function fakeOpenAI(responses) {
  const requests = [];
  return {
    requests,
    chat: {
      completions: {
        async create(req) {
          requests.push(structuredClone(req));
          return responses.shift();
        },
      },
    },
  };
}

test("runTurn calls a Vobiz tool and returns the model's answer", async () => {
  const openai = fakeOpenAI([
    toolCall("get_account_balance"),
    answer("Your balance is 100."),
  ]);
  const called = [];
  const vobiz = {
    tools: mcpTools,
    async callTool(name, args) {
      called.push([name, args]);
      return { content: [{ type: "text", text: '{"balance":"100"}' }] };
    },
  };
  const out = await runTurn({ openai, vobiz, model: "test-model", messages: [{ role: "user", content: "balance?" }] });
  assert.equal(out.reply, "Your balance is 100.");
  assert.deepEqual(out.toolCalls, [{ name: "get_account_balance", ok: true }]);
  assert.deepEqual(called, [["get_account_balance", {}]]);
  const second = openai.requests[1].messages;
  assert.equal(second[0].role, "system");
  assert.deepEqual(second.at(-1), { role: "tool", tool_call_id: "c1", content: '{"balance":"100"}' });
  assert.equal(second.at(-2).tool_calls[0].function.name, "get_account_balance");
  assert.equal(openai.requests[0].model, "test-model");
});

test("runTurn reports a failing tool to the model instead of throwing", async () => {
  const openai = fakeOpenAI([
    toolCall("list_phone_numbers", "not json"),
    answer("That failed."),
  ]);
  const vobiz = { tools: mcpTools, callTool: async () => { throw new Error("boom"); } };
  const out = await runTurn({ openai, vobiz, model: "m", messages: [{ role: "user", content: "numbers" }] });
  assert.deepEqual(out.toolCalls, [{ name: "list_phone_numbers", ok: false }]);
  assert.equal(openai.requests[1].messages.at(-1).content, "Tool error: boom");
});

test("runTurn stops after maxToolRounds", async () => {
  const loop = toolCall("list_phone_numbers");
  const openai = fakeOpenAI([loop, loop, loop]);
  const vobiz = { tools: mcpTools, callTool: async () => ({ content: [] }) };
  const out = await runTurn({ openai, vobiz, model: "m", maxToolRounds: 1, messages: [{ role: "user", content: "x" }] });
  assert.match(out.reply, /too many tool calls/);
  assert.equal(openai.requests.length, 2);
});
