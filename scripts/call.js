// Place ONE outbound call that connects the callee to this app's phone agent.
// Real and billed. Needs VOBIZ_ENABLE_CALLS=true, PUBLIC_URL, and --yes after you check the numbers.
//   npm run call -- --from +91XXXXXXXXXX --to +91YYYYYYYYYY --yes
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { connectVobiz } from "../src/vobiz-mcp.js";
import { loadPhoneConfig } from "../src/phone.js";

const { values } = parseArgs({
  options: { from: { type: "string" }, to: { type: "string" }, yes: { type: "boolean", default: false } },
});
const phone = loadPhoneConfig();
const fail = (msg) => {
  console.error(`call: ${msg}`);
  process.exit(1);
};

if (!values.from || !values.to) fail("pass --from <your Vobiz number> --to <destination>, both in E.164 (+91...)");
if (String(process.env.VOBIZ_ENABLE_CALLS).toLowerCase() !== "true") fail("set VOBIZ_ENABLE_CALLS=true to allow calls");
if (!phone.publicUrl.startsWith("https://")) fail("set PUBLIC_URL to the public https URL of the running app");

const answerUrl = `${phone.publicUrl}/voice/answer`;
console.log(`call: from ${values.from} to ${values.to}, answer URL ${answerUrl}`);
if (!values.yes) fail("this places a real, billed call. Re-run with --yes to confirm these exact numbers.");

const vobiz = await connectVobiz({ env: { ...process.env, VOBIZ_DEFAULT_ANSWER_URL: answerUrl } });
try {
  const result = await vobiz.callTool("make_call", {
    from: values.from,
    to: values.to,
    answer_url: answerUrl,
    confirm: true,
    idempotency_key: randomUUID(),
  });
  console.log(result.content.map((c) => c.text ?? "").join("\n"));
  process.exitCode = result.isError ? 1 : 0;
} finally {
  await vobiz.close();
}
